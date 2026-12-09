require("dotenv").config();

const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

function createMockSupabase() {
  console.warn(
    "[AI Studio] Supabase not configured — using in-memory mock store"
  );

  let nextId = 4;
  const creatorsStore = [
    {
      id: "1",
      name: "Aarav Mehta",
      category: "Career & Product Design",
      bio: "Product designer and mentor helping folks navigate portfolio reviews, UI craft, and career transitions.",
      price: 499,
      instagram_url: "https://instagram.com/aaravmehta",
      upi_id: "aarav@upi",
      profile_image: "/avatars/aarav.svg",
      created_at: new Date(Date.now() - 300000).toISOString()
    },
    {
      id: "2",
      name: "Diya Kapoor",
      category: "Fitness & Lifestyle",
      bio: "Certified wellness coach sharing practical routines for sustainable fitness, nutrition, and daily balance.",
      price: 799,
      instagram_url: "https://instagram.com/diyakapoor",
      upi_id: "diya@upi",
      profile_image: "/avatars/diya.svg",
      created_at: new Date(Date.now() - 200000).toISOString()
    },
    {
      id: "3",
      name: "Rohan Verma",
      category: "Tech & Startups",
      bio: "Full-stack engineer and indie founder offering 1-on-1 conversations on coding, shipping MVPs, and tech interviews.",
      price: 999,
      instagram_url: "https://instagram.com/rohanverma",
      upi_id: "rohan@upi",
      profile_image: "/avatars/rohan.svg",
      created_at: new Date(Date.now() - 100000).toISOString()
    }
  ];

  const uploadedFiles = new Map();

  function createQuery(table) {
    const state = {
      op: "select",
      payload: null,
      filters: [],
      orderBy: null,
      limitCount: null,
      expectSingle: false,
      expectMaybeSingle: false
    };

    function execute() {
      if (table !== "creators") {
        return { data: state.expectSingle || state.expectMaybeSingle ? null : [], error: null };
      }

      if (state.op === "select") {
        let rows = creatorsStore.slice();
        for (const f of state.filters) {
          rows = rows.filter((item) => String(item[f.col]) === String(f.val));
        }
        if (state.orderBy) {
          const { col, ascending } = state.orderBy;
          rows.sort((a, b) => {
            const av = a[col] ?? "";
            const bv = b[col] ?? "";
            if (av < bv) return ascending ? -1 : 1;
            if (av > bv) return ascending ? 1 : -1;
            return 0;
          });
        }
        if (typeof state.limitCount === "number" && state.limitCount >= 0) {
          rows = rows.slice(0, state.limitCount);
        }
        if (state.expectMaybeSingle) {
          return { data: rows.length ? { ...rows[0] } : null, error: null };
        }
        if (state.expectSingle) {
          if (!rows.length) {
            return { data: null, error: { code: "PGRST116", message: "Not found" } };
          }
          return { data: { ...rows[0] }, error: null };
        }
        return { data: rows.map((r) => ({ ...r })), error: null };
      }

      if (state.op === "insert") {
        const rows = (Array.isArray(state.payload) ? state.payload : [state.payload]).map(
          (row) => {
            const created = {
              id: String(nextId++),
              created_at: new Date().toISOString(),
              ...row
            };
            creatorsStore.push(created);
            return { ...created };
          }
        );
        return {
          data: state.expectSingle || state.expectMaybeSingle ? rows[0] || null : rows,
          error: null
        };
      }

      if (state.op === "update") {
        let updated = null;
        const safePatch = { ...(state.payload || {}) };
        delete safePatch.id;
        delete safePatch.created_at;
        for (let i = 0; i < creatorsStore.length; i++) {
          const matches = state.filters.every(
            (f) => String(creatorsStore[i][f.col]) === String(f.val)
          );
          if (matches) {
            creatorsStore[i] = { ...creatorsStore[i], ...safePatch };
            updated = { ...creatorsStore[i] };
            break;
          }
        }
        if (!updated) {
          if (state.expectMaybeSingle) {
            return { data: null, error: null };
          }
          return { data: null, error: { code: "PGRST116", message: "Creator not found" } };
        }
        return {
          data: state.expectSingle || state.expectMaybeSingle ? updated : [updated],
          error: null
        };
      }

      if (state.op === "delete") {
        const idx = creatorsStore.findIndex((item) =>
          state.filters.every((f) => String(item[f.col]) === String(f.val))
        );
        if (idx === -1) {
          if (state.expectMaybeSingle) {
            return { data: null, error: null };
          }
          return { data: null, error: { code: "PGRST116", message: "Creator not found" } };
        }
        const [removed] = creatorsStore.splice(idx, 1);
        return {
          data: state.expectSingle || state.expectMaybeSingle ? removed : [removed],
          error: null
        };
      }

      return { data: null, error: null };
    }

    const builder = {
      select() {
        return builder;
      },
      order(col, opts = {}) {
        state.orderBy = { col, ascending: opts.ascending !== false };
        return builder;
      },
      limit(n) {
        state.limitCount = Number(n);
        return builder;
      },
      eq(col, val) {
        state.filters.push({ col, val });
        return builder;
      },
      insert(rows) {
        state.op = "insert";
        state.payload = rows;
        return builder;
      },
      update(patch) {
        state.op = "update";
        state.payload = patch;
        return builder;
      },
      delete() {
        state.op = "delete";
        return builder;
      },
      single() {
        state.expectSingle = true;
        return Promise.resolve(execute());
      },
      maybeSingle() {
        state.expectMaybeSingle = true;
        return Promise.resolve(execute());
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      }
    };

    return builder;
  }

  return {
    __isMock: true,
    __getUploadedFile(fileName) {
      return uploadedFiles.get(fileName) || null;
    },
    from(table) {
      return createQuery(table);
    },
    storage: {
      from() {
        return {
          async upload(fileName, buffer, opts = {}) {
            uploadedFiles.set(fileName, {
              buffer,
              contentType: opts.contentType || "application/octet-stream"
            });
            return { data: { path: fileName }, error: null };
          },
          getPublicUrl(fileName) {
            return {
              data: {
                publicUrl: `/uploads/${encodeURIComponent(fileName)}`
              }
            };
          }
        };
      }
    }
  };
}

const supabase =
  supabaseUrl && supabaseSecretKey
    ? createClient(supabaseUrl, supabaseSecretKey)
    : createMockSupabase();

module.exports = supabase;