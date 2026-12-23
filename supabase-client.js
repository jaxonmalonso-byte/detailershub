/**
 * DetailersHub – shared Supabase client + data helpers
 * Include this before your main app script, or import as a module.
 *
 * Usage in a module page:
 *   import { db, loadApprovedDetailers, createBooking, ... } from './10-supabase-client.js'
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const SUPABASE_URL = "https://ohnxqvgyaiosjvizgcxj.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_oBfo5QVNO2bBgpa-p7jvtw_ufOMRgYX"; // rotate if needed

export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------- Auth helpers ----------
export async function getSession() {
  const { data: { session } } = await db.auth.getSession();
  return session;
}

export async function getCurrentUser() {
  const { data: { user } } = await db.auth.getUser();
  return user;
}

export async function getProfile() {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data } = await db.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return data;
}

// ---------- Detailers ----------
export async function loadApprovedDetailers() {
  const { data, error } = await db
    .from("detailers")
    .select("*")
    .eq("is_active", true)
    .order("rating_avg", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function loadDetailer(id) {
  const { data, error } = await db
    .from("detailers")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

// ---------- Applications ----------
export async function submitApplication(payload) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in required");
  const { data, error } = await db
    .from("applications")
    .insert({ ...payload, user_id: user.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function loadMyApplications() {
  const user = await getCurrentUser();
  if (!user) return [];
  const { data, error } = await db
    .from("applications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ---------- Bookings ----------
export async function loadMyBookings() {
  const user = await getCurrentUser();
  if (!user) return [];
  const { data, error } = await db
    .from("bookings")
    .select("*, detailers(business_name, business_photo_url)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  // RLS already limits to the caller's bookings
  return data || [];
}

// ---------- Work feed ----------
export async function loadWorkFeed(limit = 30) {
  const { data, error } = await db
    .from("work_posts")
    .select("*, detailers(business_name, business_photo_url)")
    .eq("is_public", true)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function publishWorkPost({ detailerId, bookingId, vehicle, service, caption, photoUrls }) {
  const { data, error } = await db
    .from("work_posts")
    .insert({
      detailer_id: detailerId,
      booking_id: bookingId || null,
      vehicle_type: vehicle,
      service,
      caption: caption || null,
      photo_urls: photoUrls,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ---------- Reviews ----------
export async function submitReview({ bookingId, detailerId, rating, comment }) {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in required");
  const { data, error } = await db
    .from("reviews")
    .insert({
      booking_id: bookingId,
      customer_id: user.id,
      detailer_id: detailerId,
      rating,
      comment: comment || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function loadDetailerReviews(detailerId) {
  const { data, error } = await db
    .from("reviews")
    .select("*")
    .eq("detailer_id", detailerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ---------- Storage ----------
export async function uploadWorkPhotos(files, detailerId) {
  const urls = [];
  for (const file of files) {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${detailerId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await db.storage
      .from("work-photos")
      .upload(path, file, { cacheControl: "3600", upsert: false });
    if (error) throw error;
    const { data: { publicUrl } } = db.storage.from("work-photos").getPublicUrl(path);
    urls.push(publicUrl);
  }
  return urls;
}

export async function uploadPortfolioPhotos(files, userId) {
  const urls = [];
  for (const file of files) {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await db.storage
      .from("portfolio")
      .upload(path, file, { cacheControl: "3600", upsert: false });
    if (error) throw error;
    const { data: { publicUrl } } = db.storage.from("portfolio").getPublicUrl(path);
    urls.push(publicUrl);
  }
  return urls;
}

// ---------- Edge Function callers ----------
async function callFunction(name, body = {}) {
  const session = await getSession();
  if (!session) throw new Error("Sign in required");
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

export function createCheckout(payload) {
  return callFunction("create-checkout", payload);
}

export function startConnectOnboarding() {
  return callFunction("create-connect-account");
}

export function confirmJob(bookingId, role) {
  return callFunction("confirm-job", { booking_id: bookingId, role });
}

export function requestRefund(bookingId, reason, amount) {
  return callFunction("request-refund", { booking_id: bookingId, reason, amount });
}
