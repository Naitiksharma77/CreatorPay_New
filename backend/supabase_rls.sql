-- CreatorPay / FriendConnect Supabase Schema & RLS Policies
-- Run in Supabase SQL Editor if updating creator records or upi_id is blocked by RLS or missing column.

-- 1. Ensure optional columns used by Admin Dashboard exist on public.creators without modifying existing rows
ALTER TABLE public.creators
  ADD COLUMN IF NOT EXISTS instagram_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS upi_id TEXT DEFAULT '';

-- 2. Enable RLS on public.creators
ALTER TABLE public.creators ENABLE ROW LEVEL SECURITY;

-- 3. Public read-only access for Explore / Home / Profile pages
DROP POLICY IF EXISTS "Allow public read creators" ON public.creators;
CREATE POLICY "Allow public read creators"
  ON public.creators
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 4. Restrict INSERT, UPDATE, DELETE on public.creators to service_role (backend admin API)
-- Note: Backend must use SUPABASE_SECRET_KEY (service_role key), never the anon key.
DROP POLICY IF EXISTS "Allow service_role insert creators" ON public.creators;
CREATE POLICY "Allow service_role insert creators"
  ON public.creators
  FOR INSERT
  TO service_role
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role update creators" ON public.creators;
CREATE POLICY "Allow service_role update creators"
  ON public.creators
  FOR UPDATE
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role delete creators" ON public.creators;
CREATE POLICY "Allow service_role delete creators"
  ON public.creators
  FOR DELETE
  TO service_role
  USING (true);

-- 5. Storage bucket policies for creator-images
DROP POLICY IF EXISTS "Public read creator-images" ON storage.objects;
CREATE POLICY "Public read creator-images"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'creator-images');

DROP POLICY IF EXISTS "Service role manage creator-images" ON storage.objects;
CREATE POLICY "Service role manage creator-images"
  ON storage.objects
  FOR ALL
  TO service_role
  USING (bucket_id = 'creator-images')
  WITH CHECK (bucket_id = 'creator-images');
