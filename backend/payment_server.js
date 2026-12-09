require("dotenv").config();

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const multer = require("multer");

const razorpay = require("./payment_config");
const supabase = require("./supabase_config");

const app = express();
app.set("trust proxy", true);

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const revokedTokens = new Set();

let claimedAdminCredential = null;

const ALLOWED_IMAGE_MIME_TYPES = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif"
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024
  }
});

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      const allowedOrigins = new Set();
      if (process.env.APP_URL) {
        try {
          allowedOrigins.add(new URL(process.env.APP_URL).origin);
        } catch {
          // Ignore malformed APP_URL
        }
      }

      try {
        const parsed = new URL(origin);
        if (
          parsed.hostname === "localhost" ||
          parsed.hostname === "127.0.0.1" ||
          parsed.hostname.endsWith(".run.app") ||
          allowedOrigins.has(origin)
        ) {
          return callback(null, true);
        }
      } catch {
        return callback(new Error("Invalid origin"));
      }

      return callback(new Error("CORS origin not allowed"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use(express.json());


// ======================================
// HELPER FUNCTIONS
// ======================================

function sendError(res, statusCode, message, error = null, code = null) {
  if (error) {
    console.error(`[CreatorPay API] ${message}:`, {
      code: error.code || code || undefined,
      status: error.status || error.statusCode || undefined,
      message: error.message || String(error)
    });
  } else {
    console.error(`[CreatorPay API] ${message}`);
  }

  return res.status(statusCode).json({
    success: false,
    ...(code ? { code } : {}),
    message
  });
}


function getRazorpayKeyId() {
  return (
    process.env.RAZORPAY_KEY_ID ||
    process.env.RAZORPAY_KEY ||
    ""
  );
}


function getNumericPrice(price) {
  const amount = Number(price);

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  return amount;
}


function validateCreatorId(rawId) {
  if (typeof rawId !== "string") {
    return null;
  }

  const trimmed = rawId.trim();

  if (
    !trimmed ||
    trimmed === "undefined" ||
    trimmed === "null" ||
    trimmed.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(trimmed)
  ) {
    return null;
  }

  return trimmed;
}


function sanitizeExternalUrl(value) {
  if (value === undefined || value === null) {
    return "";
  }

  const trimmed = String(value).trim();
  if (!trimmed) {
    return "";
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}


function sanitizeImageUrl(value) {
  if (value === undefined || value === null) {
    return "";
  }

  const trimmed = String(value).trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed.startsWith("/uploads/") || trimmed.startsWith("/avatars/")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}


function mapSupabaseError(error, fallbackMessage) {
  const code = String(error?.code || "");
  const status = Number(error?.status || error?.statusCode || 0);
  const rawMessage = String(error?.message || "");
  const lower = rawMessage.toLowerCase();

  if (
    code === "42501" ||
    status === 401 ||
    status === 403 ||
    lower.includes("row-level security") ||
    lower.includes("permission denied") ||
    lower.includes("not authorized")
  ) {
    return {
      statusCode: 403,
      code: "DB_PERMISSION_DENIED",
      message: "Database permission denied. Check Supabase RLS policies or server service-role key."
    };
  }

  if (code === "PGRST116") {
    return {
      statusCode: 404,
      code: "CREATOR_NOT_FOUND",
      message: "Creator record not found."
    };
  }

  if (code === "22P02") {
    return {
      statusCode: 400,
      code: "INVALID_CREATOR_ID",
      message: "Invalid creator ID or field format."
    };
  }

  if (code === "PGRST204" || code === "42703") {
    return {
      statusCode: 400,
      code: "SCHEMA_MISMATCH",
      message: "Database schema mismatch: verify the creators table contains all required columns (including upi_id)."
    };
  }

  if (code === "23505") {
    return {
      statusCode: 409,
      code: "DUPLICATE_RECORD",
      message: "A creator record with this value already exists."
    };
  }

  return {
    statusCode: 500,
    code: "DATABASE_ERROR",
    message: rawMessage ? `${fallbackMessage}: ${rawMessage}` : fallbackMessage
  };
}


// ======================================
// ADMIN AUTHENTICATION HELPERS
// ======================================

function getConfiguredAdminPasscode() {
  return (
    process.env.ADMIN_PASSCODE ||
    process.env.ADMIN_PASSWORD ||
    ""
  ).trim();
}


function hashPasscode(passcode, saltHex) {
  return crypto.scryptSync(passcode, saltHex, 64).toString("hex");
}


function verifyPasscode(candidate) {
  const configuredPasscode = getConfiguredAdminPasscode();

  if (configuredPasscode) {
    const candidateDigest = crypto
      .createHash("sha256")
      .update(String(candidate))
      .digest();
    const expectedDigest = crypto
      .createHash("sha256")
      .update(configuredPasscode)
      .digest();
    return crypto.timingSafeEqual(candidateDigest, expectedDigest);
  }

  if (!claimedAdminCredential) {
    return false;
  }

  const candidateHash = Buffer.from(
    hashPasscode(String(candidate), claimedAdminCredential.salt),
    "hex"
  );
  const storedHash = Buffer.from(claimedAdminCredential.hash, "hex");

  if (candidateHash.length !== storedHash.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateHash, storedHash);
}


function issueAdminToken() {
  const payload = {
    role: "admin",
    jti: crypto.randomBytes(12).toString("hex"),
    exp: Date.now() + SESSION_TTL_MS
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}


function verifyBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token || revokedTokens.has(token)) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);

  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    );
    if (
      !payload ||
      payload.role !== "admin" ||
      typeof payload.exp !== "number" ||
      payload.exp < Date.now()
    ) {
      return null;
    }
    return { token, payload };
  } catch {
    return null;
  }
}


function requireAdmin(req, res, next) {
  const session = verifyBearerToken(req);

  if (!session) {
    return sendError(
      res,
      401,
      "Unauthorized administrator. Please sign in to modify creator records.",
      null,
      "UNAUTHORIZED"
    );
  }

  req.adminSession = session;
  return next();
}


// ======================================
// ADMIN AUTH ROUTES
// ======================================

app.get("/api/admin/auth-status", (req, res) => {
  const configuredPasscode = getConfiguredAdminPasscode();
  const session = verifyBearerToken(req);

  res.json({
    success: true,
    mode: configuredPasscode
      ? "env"
      : claimedAdminCredential
        ? "claimed"
        : "setup_required",
    authenticated: Boolean(session)
  });
});


app.post("/api/admin/setup", (req, res) => {
  if (getConfiguredAdminPasscode() || claimedAdminCredential) {
    return sendError(
      res,
      409,
      "Admin passcode is already configured. Please sign in.",
      null,
      "ADMIN_ALREADY_CONFIGURED"
    );
  }

  const passcode = typeof req.body?.passcode === "string"
    ? req.body.passcode.trim()
    : "";

  if (passcode.length < 6) {
    return sendError(
      res,
      400,
      "Passcode must be at least 6 characters long.",
      null,
      "INVALID_PASSCODE"
    );
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPasscode(passcode, salt);
  claimedAdminCredential = { salt, hash };

  const token = issueAdminToken();

  return res.json({
    success: true,
    message: "Admin passcode configured successfully.",
    token
  });
});


app.post("/api/admin/login", (req, res) => {
  const configuredPasscode = getConfiguredAdminPasscode();

  if (!configuredPasscode && !claimedAdminCredential) {
    return sendError(
      res,
      409,
      "Admin passcode has not been set up yet.",
      null,
      "SETUP_REQUIRED"
    );
  }

  const passcode = typeof req.body?.passcode === "string"
    ? req.body.passcode.trim()
    : "";

  if (!passcode) {
    return sendError(
      res,
      400,
      "Admin passcode is required.",
      null,
      "PASSCODE_REQUIRED"
    );
  }

  if (!verifyPasscode(passcode)) {
    return sendError(
      res,
      401,
      "Unauthorized administrator: incorrect passcode.",
      null,
      "UNAUTHORIZED"
    );
  }

  const token = issueAdminToken();

  return res.json({
    success: true,
    message: "Signed in successfully.",
    token
  });
});


app.post("/api/admin/logout", (req, res) => {
  const session = verifyBearerToken(req);
  if (session) {
    revokedTokens.add(session.token);
  }
  return res.json({
    success: true,
    message: "Signed out successfully."
  });
});


// ======================================
// BACKEND STATUS
// ======================================

app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    message: "CreatorPay backend is running!",
    razorpayConfigured: Boolean(
      getRazorpayKeyId()
    )
  });
});


// ======================================
// GET ALL CREATORS
// ======================================

app.get("/api/creators", async (req, res) => {
  try {
    const {
      data,
      error
    } = await supabase
      .from("creators")
      .select("*")
      .order("created_at", {
        ascending: false
      });

    if (error) {
      const mapped = mapSupabaseError(error, "Unable to load creators");
      return sendError(
        res,
        mapped.statusCode,
        mapped.message,
        error,
        mapped.code
      );
    }

    return res.json({
      success: true,
      creators: data || []
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Server error while loading creators",
      error,
      "SERVER_ERROR"
    );
  }
});


// ======================================
// UPLOAD CREATOR PROFILE IMAGE
// ======================================

app.post(
  "/api/upload-creator-image",
  requireAdmin,
  (req, res, next) => {
    upload.single("profile_image")(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          return sendError(
            res,
            400,
            "Image upload failed: file exceeds the 5MB size limit.",
            err,
            "IMAGE_TOO_LARGE"
          );
        }
        return sendError(
          res,
          400,
          `Image upload failed: ${err.message || "invalid upload request"}`,
          err,
          "IMAGE_UPLOAD_INVALID"
        );
      }
      return next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        return sendError(
          res,
          400,
          "Profile image file is required.",
          null,
          "IMAGE_REQUIRED"
        );
      }

      const mimeType = String(req.file.mimetype || "").toLowerCase();
      const safeExtension = ALLOWED_IMAGE_MIME_TYPES[mimeType];

      if (!safeExtension) {
        return sendError(
          res,
          400,
          "Image upload failed: unsupported file type. Use JPG, PNG, WEBP, or GIF.",
          null,
          "INVALID_IMAGE_TYPE"
        );
      }

      const fileName =
        `creator_${Date.now()}_${crypto
          .randomBytes(4)
          .toString("hex")}.${safeExtension}`;

      const {
        error
      } = await supabase.storage
        .from("creator-images")
        .upload(
          fileName,
          req.file.buffer,
          {
            contentType: mimeType,
            upsert: false
          }
        );

      if (error) {
        const mapped = mapSupabaseError(error, "Image upload failed");
        if (String(error.message || "").toLowerCase().includes("bucket")) {
          return sendError(
            res,
            404,
            "Image upload failed: Supabase storage bucket 'creator-images' was not found.",
            error,
            "BUCKET_NOT_FOUND"
          );
        }
        return sendError(
          res,
          mapped.statusCode,
          mapped.message,
          error,
          mapped.code
        );
      }

      const {
        data: publicUrlData
      } = supabase.storage
        .from("creator-images")
        .getPublicUrl(fileName);

      if (!publicUrlData?.publicUrl) {
        return sendError(
          res,
          500,
          "Image upload failed: unable to obtain public image URL.",
          null,
          "IMAGE_URL_ERROR"
        );
      }

      return res.json({
        success: true,
        message:
          "Profile image uploaded successfully",
        image_url:
          publicUrlData.publicUrl
      });

    } catch (error) {
      return sendError(
        res,
        500,
        "Image upload failed",
        error,
        "IMAGE_UPLOAD_FAILED"
      );
    }
  }
);


// ======================================
// ADD CREATOR
// ======================================

app.post("/api/creators", requireAdmin, async (req, res) => {
  try {
    const {
      name,
      category,
      bio,
      price,
      instagram_url,
      upi_id,
      profile_image
    } = req.body;

    if (
      !name ||
      !String(name).trim() ||
      price === undefined ||
      price === null ||
      price === ""
    ) {
      return sendError(
        res,
        400,
        "Name and price are required.",
        null,
        "VALIDATION_ERROR"
      );
    }

    const numericPrice =
      getNumericPrice(price);

    if (numericPrice === null) {
      return sendError(
        res,
        400,
        "Invalid price: price must be a valid positive number.",
        null,
        "INVALID_PRICE"
      );
    }

    const safeInstagramUrl = sanitizeExternalUrl(instagram_url);
    if (safeInstagramUrl === null) {
      return sendError(
        res,
        400,
        "Instagram URL must be a valid http or https URL.",
        null,
        "INVALID_URL"
      );
    }

    const safeProfileImage = sanitizeImageUrl(profile_image);
    if (safeProfileImage === null) {
      return sendError(
        res,
        400,
        "Invalid profile image URL.",
        null,
        "INVALID_IMAGE_URL"
      );
    }

    let tableColumns = null;
    const { data: sampleRows } = await supabase
      .from("creators")
      .select("*")
      .limit(1);

    if (Array.isArray(sampleRows) && sampleRows.length > 0 && sampleRows[0]) {
      tableColumns = new Set(Object.keys(sampleRows[0]));
    }

    const insertPayload = {
      name: String(name).trim(),
      category: category ? String(category).trim() : "",
      bio: bio ? String(bio).trim() : "",
      price: numericPrice,
      profile_image: safeProfileImage
    };

    const skippedColumns = [];

    if (!tableColumns || tableColumns.has("instagram_url")) {
      insertPayload.instagram_url = safeInstagramUrl;
    } else if (safeInstagramUrl) {
      skippedColumns.push("instagram_url");
    }

    if (!tableColumns || tableColumns.has("upi_id")) {
      insertPayload.upi_id = upi_id ? String(upi_id).trim() : "";
    } else if (upi_id && String(upi_id).trim()) {
      skippedColumns.push("upi_id");
    }

    let {
      data,
      error
    } = await supabase
      .from("creators")
      .insert([insertPayload])
      .select()
      .single();

    if (error && String(error.code || "") === "PGRST204") {
      const msg = String(error.message || "");
      const fallbackPayload = { ...insertPayload };
      if (msg.includes("instagram_url")) {
        delete fallbackPayload.instagram_url;
        if (safeInstagramUrl) skippedColumns.push("instagram_url");
      }
      if (msg.includes("upi_id")) {
        delete fallbackPayload.upi_id;
        if (upi_id && String(upi_id).trim()) skippedColumns.push("upi_id");
      }
      ({ data, error } = await supabase
        .from("creators")
        .insert([fallbackPayload])
        .select()
        .single());
    }

    if (error) {
      const mapped = mapSupabaseError(error, "Unable to add creator");
      return sendError(
        res,
        mapped.statusCode,
        mapped.message,
        error,
        mapped.code
      );
    }

    return res.json({
      success: true,
      message: "Creator added successfully",
      creator: data,
      ...(skippedColumns.length > 0
        ? {
            warnings: [
              `Saved creator, but columns (${[...new Set(skippedColumns)].join(", ")}) do not exist in the creators table yet.`
            ]
          }
        : {})
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Creator creation failed",
      error,
      "CREATE_FAILED"
    );
  }
});


// ======================================
// UPDATE CREATOR
// ======================================

app.put("/api/creators/:id", requireAdmin, async (req, res) => {
  try {
    const creatorId = validateCreatorId(req.params.id);

    if (!creatorId) {
      return sendError(
        res,
        400,
        "Invalid creator ID.",
        null,
        "INVALID_CREATOR_ID"
      );
    }

    const {
      name,
      category,
      bio,
      price,
      instagram_url,
      upi_id,
      profile_image
    } = req.body;

    if (
      !name ||
      !String(name).trim() ||
      price === undefined ||
      price === null ||
      price === ""
    ) {
      return sendError(
        res,
        400,
        "Creator name and collaboration price are required.",
        null,
        "VALIDATION_ERROR"
      );
    }

    const numericPrice =
      getNumericPrice(price);

    if (numericPrice === null) {
      return sendError(
        res,
        400,
        "Invalid price: price must be a valid positive number.",
        null,
        "INVALID_PRICE"
      );
    }

    const safeInstagramUrl = sanitizeExternalUrl(instagram_url);
    if (safeInstagramUrl === null) {
      return sendError(
        res,
        400,
        "Instagram URL must be a valid http or https URL.",
        null,
        "INVALID_URL"
      );
    }

    let resolvedNewImage = null;
    if (profile_image !== undefined && profile_image !== null && String(profile_image).trim() !== "") {
      resolvedNewImage = sanitizeImageUrl(profile_image);
      if (resolvedNewImage === null) {
        return sendError(
          res,
          400,
          "Invalid profile image URL.",
          null,
          "INVALID_IMAGE_URL"
        );
      }
    }

    // 1. Confirm the target creator exists and inspect actual table columns
    const {
      data: existingCreator,
      error: lookupError
    } = await supabase
      .from("creators")
      .select("*")
      .eq("id", creatorId)
      .maybeSingle();

    if (lookupError) {
      const mapped = mapSupabaseError(lookupError, "Database lookup failed");
      return sendError(
        res,
        mapped.statusCode,
        mapped.message,
        lookupError,
        mapped.code
      );
    }

    if (!existingCreator) {
      return sendError(
        res,
        404,
        "Creator record not found.",
        null,
        "CREATOR_NOT_FOUND"
      );
    }

    const hasColumn = (col) =>
      Object.prototype.hasOwnProperty.call(existingCreator, col);

    const updatePayload = {
      name: String(name).trim(),
      category: category !== undefined ? String(category || "").trim() : (existingCreator.category || ""),
      bio: bio !== undefined ? String(bio || "").trim() : (existingCreator.bio || ""),
      price: numericPrice,
      profile_image: resolvedNewImage || existingCreator.profile_image || ""
    };

    const skippedColumns = [];

    if (instagram_url !== undefined) {
      if (hasColumn("instagram_url")) {
        updatePayload.instagram_url = safeInstagramUrl;
      } else if (safeInstagramUrl) {
        skippedColumns.push("instagram_url");
      }
    }

    if (upi_id !== undefined) {
      if (hasColumn("upi_id")) {
        updatePayload.upi_id = String(upi_id || "").trim();
      } else if (String(upi_id || "").trim()) {
        skippedColumns.push("upi_id");
      }
    }

    const {
      data,
      error
    } = await supabase
      .from("creators")
      .update(updatePayload)
      .eq("id", creatorId)
      .select()
      .maybeSingle();

    if (error) {
      const mapped = mapSupabaseError(error, "Database update failed");
      return sendError(
        res,
        mapped.statusCode,
        mapped.message,
        error,
        mapped.code
      );
    }

    if (!data) {
      return sendError(
        res,
        403,
        "Database permission denied: Supabase RLS policy blocked updating this creator record.",
        null,
        "DB_PERMISSION_DENIED"
      );
    }

    return res.json({
      success: true,
      message: "Creator updated successfully",
      creator: data,
      ...(skippedColumns.length > 0
        ? {
            warnings: [
              `Updated creator, but columns (${skippedColumns.join(", ")}) do not exist in the Supabase creators table yet.`
            ]
          }
        : {})
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Database update failed",
      error,
      "UPDATE_FAILED"
    );
  }
});


// ======================================
// DELETE CREATOR
// ======================================

app.delete("/api/creators/:id", requireAdmin, async (req, res) => {
  try {
    const creatorId = validateCreatorId(req.params.id);

    if (!creatorId) {
      return sendError(
        res,
        400,
        "Invalid creator ID.",
        null,
        "INVALID_CREATOR_ID"
      );
    }

    const {
      data,
      error
    } = await supabase
      .from("creators")
      .delete()
      .eq("id", creatorId)
      .select()
      .maybeSingle();

    if (error) {
      const mapped = mapSupabaseError(error, "Unable to delete creator");
      return sendError(
        res,
        mapped.statusCode,
        mapped.message,
        error,
        mapped.code
      );
    }

    if (!data) {
      return sendError(
        res,
        404,
        "Creator record not found.",
        null,
        "CREATOR_NOT_FOUND"
      );
    }

    return res.json({
      success: true,
      message: "Creator deleted successfully",
      creator: data
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Creator deletion failed",
      error,
      "DELETE_FAILED"
    );
  }
});


// ======================================
// CREATE RAZORPAY ORDER
// ======================================

app.post("/api/create-order", async (req, res) => {
  try {
    const {
      creatorId
    } = req.body;

    if (!creatorId) {
      return sendError(
        res,
        400,
        "Creator ID is required"
      );
    }

    const razorpayKeyId =
      getRazorpayKeyId();

    if (!razorpayKeyId && !razorpay.__isMock) {
      return sendError(
        res,
        500,
        "Razorpay key ID is not configured"
      );
    }

    const {
      data: creator,
      error: creatorError
    } = await supabase
      .from("creators")
      .select("id, name, price")
      .eq("id", creatorId)
      .single();

    if (creatorError || !creator) {
      return sendError(
        res,
        404,
        "Creator not found",
        creatorError
      );
    }

    const numericPrice =
      getNumericPrice(creator.price);

    if (numericPrice === null) {
      return sendError(
        res,
        400,
        "Creator price is invalid"
      );
    }

    const amountInPaise =
      Math.round(numericPrice * 100);

    const receipt =
      `creatorpay_${Date.now()}`;

    const order =
      await razorpay.orders.create({
        amount: amountInPaise,
        currency: "INR",
        receipt,
        notes: {
          creatorId: String(creator.id),
          creatorName: String(creator.name)
        }
      });

    return res.json({
      success: true,

      mock: Boolean(razorpay.__isMock),

      keyId: razorpayKeyId || "rzp_test_mock",

      order,

      creator: {
        id: creator.id,
        name: creator.name,
        price: creator.price
      }
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Unable to create Razorpay order",
      error
    );
  }
});


// ======================================
// VERIFY RAZORPAY PAYMENT
// ======================================

app.post("/api/verify-payment", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return sendError(
        res,
        400,
        "Payment details are required"
      );
    }

    const secret =
      process.env.RAZORPAY_KEY_SECRET;

    if (!secret) {
      return sendError(
        res,
        500,
        "Razorpay secret is not configured"
      );
    }

    const generatedSignature =
      crypto
        .createHmac("sha256", secret)
        .update(
          `${razorpay_order_id}|${razorpay_payment_id}`
        )
        .digest("hex");

    const isValid =
      crypto.timingSafeEqual(
        Buffer.from(generatedSignature),
        Buffer.from(razorpay_signature)
      );

    if (!isValid) {
      return sendError(
        res,
        400,
        "Payment verification failed"
      );
    }

    return res.json({
      success: true,
      message:
        "Payment verified successfully"
    });

  } catch (error) {
    return sendError(
      res,
      500,
      "Unable to verify payment",
      error
    );
  }
});


// ======================================
// MOCK AVATARS & UPLOADED IMAGES
// ======================================

const MOCK_AVATARS = {
  "aarav.svg": { initials: "AM", bg1: "#2563eb", bg2: "#4f46e5" },
  "diya.svg": { initials: "DK", bg1: "#0ea5e9", bg2: "#2563eb" },
  "rohan.svg": { initials: "RV", bg1: "#4f46e5", bg2: "#7c3aed" }
};

app.get("/avatars/:fileName", (req, res) => {
  const avatar = MOCK_AVATARS[req.params.fileName];
  if (!avatar) {
    return res.status(404).end();
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${avatar.bg1}"/><stop offset="100%" stop-color="${avatar.bg2}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="120" font-weight="700">${avatar.initials}</text></svg>`;
  res.setHeader("Content-Type", "image/svg+xml");
  return res.send(svg);
});

app.get("/uploads/:fileName", (req, res) => {
  if (typeof supabase.__getUploadedFile !== "function") {
    return res.status(404).end();
  }

  const file = supabase.__getUploadedFile(req.params.fileName);

  if (!file) {
    return res.status(404).end();
  }

  res.setHeader("Content-Type", file.contentType);
  return res.send(file.buffer);
});


// ======================================
// 404 ROUTE FOR API
// ======================================

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found"
  });
});


// ======================================
// STATIC FRONTEND
// ======================================

const frontendDir = path.join(__dirname, "..", "frontend");

app.get("/", (req, res) => {
  res.sendFile(path.join(frontendDir, "creator_home.html"));
});

app.use(express.static(frontendDir));


// ======================================
// START SERVER
// ======================================

app.listen(PORT, HOST, () => {
  console.log(
    `CreatorPay running on http://${HOST}:${PORT}`
  );
});