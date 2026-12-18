import { supabase } from "./supabase";
import {
  REFERRAL_REWARD_THRESHOLD,
  REFERRAL_REWARD_DAYS,
  type ReferralProgram,
  type MarketplaceInquiryStatus,
} from "@breedhub/shared";

/**
 * ONE api surface for the complete BreedHub platform, consumed by every
 * mobile interface (Buyer, Breeder, Ambassador, Admin builds). All reads and
 * writes go straight to the same Supabase backend the website uses — there is
 * no companion-app subset and no duplicate data store. Authorization is
 * enforced by RLS server-side, not here.
 */

/**
 * Access token for the current session, briefly waiting for one to appear.
 *
 * `supabase.auth.signUp()` resolves before the new session has definitely been
 * persisted. Onboarding calls `signUp()` and immediately provisions the
 * account, so reading the token once could race the write and fail with "Not
 * signed in" — on the one flow that runs exactly once, on a real person's
 * device. A short poll removes the race instead of surfacing it as an error.
 */
async function currentAccessToken(): Promise<string | null> {
  for (let i = 0; i < 20; i++) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) return data.session.access_token;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return null;
}

export type BreedRef = {
  id: string;
  name: string;
};

export type ListingThumb = {
  listing_id: string;
  url: string;
  sort_order: number;
};

export type ListingView = {
  id: string;
  title: string;
  breed_text?: string | null;
  breed_id?: string | null;
  sex?: "male" | "female" | null;
  age_text?: string | null;
  price_cents: number;
  currency: string;
  availability?: string | null;
  status: string;
  description?: string | null;
  location?: string | null;
  deposit_required_cents?: number | null;
  has_3d: boolean;
  published_at?: string | null;
  views: number;
  saved_count: number;
  breeder_id: string;
  thumb: string | null;
  breed: { name: string } | null;
  breeder: {
    display_name: string | null;
    kennel_name: string | null;
  } | null;
  dog: {
    id: string;
    name: string;
    breed_text?: string | null;
    sex: "male" | "female";
    age_text?: string | null;
    size?: string | null;
    coat?: string | null;
    color?: string | null;
    image_url?: string | null;
  } | null;
};

export type DogView = {
  id: string;
  name: string;
  breed_text?: string | null;
  breed_id?: string | null;
  sex: "male" | "female";
  birth_date?: string | null;
  age_text?: string | null;
  size?: string | null;
  coat?: string | null;
  color?: string | null;
  temperament?: string[] | null;
  description?: string | null;
  registration_number?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  website?: string | null;
  public: boolean;
  breeding_status: string;
  breeding_fee_cents?: number | null;
  is_stud: boolean;
  is_breeding_female: boolean;
  health_verified: boolean;
  microchipped: boolean;
  availability?: string | null;
  owner_id: string;
  image_url?: string | null;
};

export type BreedingProfileView = {
  id: string;
  location?: string | null;
  preferred_distance_miles?: number | null;
  pedigree?: Record<string, unknown> | null;
  health_testing?: Record<string, unknown> | null;
  temperament?: string[] | null;
  size?: string | null;
  coat?: string | null;
  color?: string | null;
  breeding_history?: Record<string, unknown> | null;
  offspring_info?: Record<string, unknown> | null;
  breeding_fee_cents?: number | null;
  availability: "available" | "planned" | "unavailable" | "inquiry_only";
  is_stud: boolean;
  is_female_available: boolean;
  active: boolean;
};

export type ConversationView = {
  id: string;
  context_type?: string | null;
  last_message_at?: string | null;
  messages: Array<{ id: string; text?: string; sender_id: string; created_at?: string }>;
  participant_count?: number;
};

/** A row in the unified mobile inbox — the other person + the thread state. */
export type ConversationListView = {
  id: string;
  context_type?: string | null;
  last_message_at?: string | null;
  last_message: string;
  unread: number;
  other: {
    id: string;
    display_name: string | null;
    handle: string | null;
    avatar_url: string | null;
  } | null;
  context_label: string | null;
};

/** Buyer → breeder marketplace inquiry, with its subject resolved. */
export type MarketplaceInquiryView = {
  id: string;
  created_at: string;
  updated_at: string;
  status: MarketplaceInquiryStatus;
  message: string;
  phone: string | null;
  breeder_note: string | null;
  responded_at: string | null;
  buyer_id: string;
  breeder_id: string;
  listing_id: string | null;
  dog_id: string | null;
  litter_id: string | null;
  conversation_id: string | null;
  counterpart: {
    id: string;
    display_name: string | null;
    handle: string | null;
    avatar_url: string | null;
    kennel_name: string | null;
  } | null;
  subject_label: string;
  subject_href: string | null;
};

export const api = {
  async fetchBreeds(): Promise<BreedRef[]> {
    const { data } = await supabase.from("breeds").select("id,name").eq("is_active", true).order("name");
    return (data as BreedRef[]) ?? [];
  },

  async fetchPublishedListings({
    breedId,
    sex,
    search,
  }: {
    breedId?: string | null;
    sex?: "male" | "female" | "any" | null;
    search?: string | null;
  }): Promise<ListingView[]> {
    let query = supabase
      .from("marketplace_listings")
      .select(
        `id,title,breed_text,breed_id,sex,age_text,price_cents,currency,availability,status,description,location,deposit_required_cents,has_3d,published_at,views,saved_count,breeder_id,
        breed:breeds(name),
        breeder:profiles(display_name,kennel_name),
        dog:dogs(id,name,breed_text,sex,age_text,size,coat,color,image_url)`
      )
      .eq("status", "published")
      .order("published_at", { ascending: false });

    if (breedId) query = query.eq("breed_id", breedId);
    if (sex && sex !== "any") query = query.eq("sex", sex);
    if (search) {
      // case-insensitive text search on title and breed_text
      query = query.or(`title.ilike.%${search}%,breed_text.ilike.%${search}%`);
    }
    query = query.range(0, 100);

    const { data } = await query;
    const rows = (data as unknown as any[]) ?? [];

    // Fetch thumbnails
    const ids = rows.map((r) => r.id);
    const thumbMap = await api.fetchThumbnails(ids);

    return rows.map((row) => ({
      ...row,
      thumb: thumbMap[row.id] ?? null,
    }));
  },

  /** One canonical listing by id — works for owners & admins on any status. */
  async fetchListing(id: string): Promise<ListingView | null> {
    const { data } = await supabase
      .from("marketplace_listings")
      .select(
        `id,title,breed_text,breed_id,sex,age_text,price_cents,currency,availability,status,description,location,deposit_required_cents,has_3d,published_at,views,saved_count,breeder_id,
        breed:breeds(name),
        breeder:profiles(display_name,kennel_name),
        dog:dogs(id,name,breed_text,sex,age_text,size,coat,color,image_url)`
      )
      .eq("id", id)
      .maybeSingle();
    const row = data as unknown as ListingView | null;
    if (!row) return null;
    const thumbs = await api.fetchThumbnails([row.id]);
    return { ...row, thumb: thumbs[row.id] ?? null };
  },

  /** My own listings (any status) — Breeder/Ambassador/Admin interfaces. */
  async fetchMyListings(breederId: string): Promise<ListingView[]> {
    const { data } = await supabase
      .from("marketplace_listings")
      .select(
        `id,title,breed_text,breed_id,sex,age_text,price_cents,currency,availability,status,description,location,deposit_required_cents,has_3d,published_at,views,saved_count,breeder_id,
        breed:breeds(name),
        breeder:profiles(display_name,kennel_name),
        dog:dogs(id,name,breed_text,sex,age_text,size,coat,color,image_url)`
      )
      .eq("breeder_id", breederId)
      .order("created_at", { ascending: false });
    const rows = (data as unknown as any[]) ?? [];
    const thumbs = await api.fetchThumbnails(rows.map((r) => r.id));
    return rows.map((row) => ({ ...row, thumb: thumbs[row.id] ?? null }));
  },

  async fetchThumbnails(listingIds: string[]): Promise<Record<string, string | null>> {
    if (listingIds.length === 0) return {};
    const { data } = await supabase
      .from("listing_media")
      .select("listing_id,url")
      .in("listing_id", listingIds)
      .order("sort_order");
    const map: Record<string, string | null> = {};
    (data as ListingThumb[] ?? []).forEach((m) => {
      if (!map[m.listing_id]) map[m.listing_id] = m.url;
    });
    return map;
  },

  async fetchDog(id: string): Promise<DogView | null> {
    const { data } = await supabase
      .from("dogs")
      .select(
        `id,name,breed_text,breed_id,sex,birth_date,age_text,size,coat,color,temperament,description,registration_number,facebook,instagram,website,public,breeding_status,breeding_fee_cents,is_stud,is_breeding_female,health_verified,microchipped,availability`
      )
      .eq("id", id)
      .single();
    return (data as unknown as DogView) ?? null;
  },

  async fetchDogMedia(dogId: string): Promise<Array<{ id: string; kind: string; url: string }>> {
    const { data } = await supabase
      .from("dog_media")
      .select("id,kind,url,thumb_url")
      .eq("dog_id", dogId)
      .order("sort_order");
    return (data as Array<{ id: string; kind: string; url: string }>) ?? [];
  },

  async fetchMyDogs(ownerId: string): Promise<DogView[]> {
    const { data } = await supabase
      .from("dogs")
      .select(
        `id,name,breed_text,breed_id,sex,birth_date,age_text,size,coat,color,temperament,description,registration_number,facebook,instagram,website,public,breeding_status,breeding_fee_cents,is_stud,is_breeding_female,health_verified,microchipped,availability`
      )
      .eq("owner_id", ownerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    return (data as unknown as DogView[]) ?? [];
  },

  /** Create a dog record (canonical BreedHub entity, shared with the website). */
  async createDog(input: {
    owner_id: string;
    name: string;
    breed_text?: string | null;
    breed_id?: string | null;
    sex: "male" | "female";
    breeding_status?: string;
    temperament?: string[];
    description?: string | null;
    color?: string | null;
    size?: string | null;
    coat?: string | null;
    birth_date?: string | null;
    registration_number?: string | null;
    microchipped?: boolean;
    public?: boolean;
  }): Promise<{ id: string } | { error: string }> {
    const { data, error } = await supabase
      .from("dogs")
      .insert({
        breeding_status: "not_available",
        ...input,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    return { id: data!.id };
  },

  async updateDog(
    dogId: string,
    patch: Partial<{
      name: string;
      breed_text: string | null;
      breed_id: string | null;
      sex: "male" | "female";
      breeding_status: string;
      is_stud: boolean;
      is_breeding_female: boolean;
      temperament: string[];
      description: string | null;
      color: string | null;
      size: string | null;
      coat: string | null;
      birth_date: string | null;
      registration_number: string | null;
      breeding_fee_cents: number | null;
      availability: string | null;
      microchipped: boolean;
      health_verified: boolean;
      public: boolean;
      updated_at: string;
    }>,
  ): Promise<{ error: string | null }> {
    const { error } = await supabase.from("dogs").update(patch).eq("id", dogId);
    return { error: error?.message ?? null };
  },

  async softDeleteDog(dogId: string): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from("dogs")
      .update({ deleted_at: new Date().toISOString(), public: false })
      .eq("id", dogId);
    return { error: error?.message ?? null };
  },

  async fetchBreedingProfile(dogId: string): Promise<BreedingProfileView | null> {
    const { data } = await supabase
      .from("breeding_profiles")
      .select(
        `id,location,preferred_distance_miles,pedigree,health_testing,temperament,size,coat,color,breeding_history,offspring_info,breeding_fee_cents,availability,is_stud,is_female_available,active`
      )
      .eq("dog_id", dogId)
      .single();
    return (data as unknown as BreedingProfileView) ?? null;
  },

  /** BreedMatch candidates (active breeding profiles with owner + dog info). */
  async fetchBreedMatchCandidates(opts: {
    breedId?: string | null;
    sex?: "male" | "female" | null;
    search?: string | null;
  } = {}): Promise<Array<BreedingProfileView & {
    dog_id: string;
    dog_name: string;
    owner_name: string | null;
    owner_id: string;
  }>> {
    let query = supabase
      .from("breeding_profiles")
      .select(
        `id,dog_id,owner_id,location,preferred_distance_miles,pedigree,health_testing,temperament,size,coat,color,breeding_fee_cents,availability,is_stud,is_female_available,active,
        dog:dogs!breeding_profiles_dog_id_fkey(id,name,sex,breed_text),
        owner:profiles(display_name)`
      )
      .eq("active", true)
      .neq("availability", "unavailable")
      .limit(60);
    if (opts.breedId) query = query.eq("breed_id", opts.breedId);
    if (opts.sex) query = query.eq("sex", opts.sex);
    if (opts.search) query = query.ilike("dog.name", `%${opts.search}%`);
    const { data } = await query;
    return ((data as unknown as any[]) ?? []).map((row) => ({
      ...row,
      dog_name: row.dog?.name ?? "Unknown",
      dog_id: row.dog?.id ?? row.dog_id,
      owner_name: row.owner?.display_name ?? null,
      owner_id: row.owner_id,
    }));
  },

  async fetchMyLitters(breederId: string): Promise<
    Array<{ id: string; breed_text: string | null; expected_birth_date: string | null; actual_birth_date: string | null; num_puppies: number | null; available_puppies: number | null; reserved_puppies: number | null; sold_puppies: number | null; description: string | null; base_price_cents: number | null; status: string }>
  > {
    const { data } = await supabase
      .from("litters")
      .select("*")
      .eq("breeder_id", breederId)
      .order("created_at", { ascending: false });
    return (data as any[]) ?? [];
  },

  async createLitter(input: {
    breeder_id: string;
    breed_text?: string | null;
    expected_birth_date?: string | null;
    description?: string | null;
    base_price_cents?: number | null;
    status?: string;
  }): Promise<{ id: string } | { error: string }> {
    const { data, error } = await supabase.from("litters").insert(input).select("id").single();
    if (error) return { error: error.message };
    return { id: data!.id };
  },

  async updateLitter(litterId: string, patch: Record<string, unknown>): Promise<{ error: string | null }> {
    const { error } = await supabase.from("litters").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", litterId);
    return { error: error?.message ?? null };
  },

  async createListing(input: {
    breeder_id: string;
    title: string;
    breed_text?: string | null;
    breed_id?: string | null;
    dog_id?: string | null;
    sex?: "male" | "female" | null;
    price_cents: number;
    description?: string | null;
    location?: string | null;
    status?: string;
    currency?: string;
  }): Promise<{ id: string } | { error: string }> {
    const { data, error } = await supabase
      .from("marketplace_listings")
      .insert({ currency: "USD", status: "draft", ...input })
      .select("id")
      .single();
    if (error) return { error: error.message };
    return { id: data!.id };
  },

  async updateListing(id: string, patch: Record<string, unknown>): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from("marketplace_listings")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id);
    return { error: error?.message ?? null };
  },

  async fetchMyInquiries(breederId: string): Promise<
    Array<{ id: string; created_at: string; status: string; message: string | null; requesting_breeder_id: string; proposed_dog_id: string | null; requesting_dog_id: string | null }>
  > {
    const { data } = await supabase
      .from("breeding_inquiries")
      .select("*")
      .or(`receiving_breeder_id.eq.${breederId},requesting_breeder_id.eq.${breederId}`)
      .order("created_at", { ascending: false })
      .limit(50);
    return (data as any[]) ?? [];
  },

  async respondToInquiry(id: string, status: "accepted" | "declined" | "requested_info"): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from("breeding_inquiries")
      .update({ status, responded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", id);
    return { error: error?.message ?? null };
  },

  async fetchConversation(recipientId: string): Promise<string | null> {
    // Ensure (or reuse) a 1:1 conversation via the shared backend function.
    const { data, error } = await supabase.rpc("ensure_conversation", {
      p_recipient: recipientId,
      p_context_type: "general",
      p_context_id: null,
    });
    if (error) return null;
    return (data as string) ?? null;
  },

  async sendMessage(conversationId: string, text: string): Promise<boolean> {
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user?.id;
    if (!me) return false;
    const { error } = await supabase.from("messages").insert({
      conversation_id: conversationId,
      sender_id: me,
      text,
      status: "sent",
    });
    if (error) return false;
    await supabase
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", conversationId);
    return true;
  },

  async saveListing(listingId: string): Promise<boolean> {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session?.user?.id) return false;
    const { data: existing } = await supabase
      .from("saved_items")
      .select("id")
      .eq("user_id", session.user.id)
      .eq("target_type", "listing")
      .eq("target_id", listingId)
      .maybeSingle();

    if (existing) {
      await supabase.from("saved_items").delete().eq("id", existing.id);
    } else {
      await supabase.from("saved_items").insert({
        user_id: session.user.id,
        target_type: "listing",
        target_id: listingId,
      });
    }
    return true;
  },

  async toggleSave(targetType: "dog" | "listing" | "breeder" | "post" | "breed", targetId: string): Promise<boolean> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return false;
    const { data: existing } = await supabase
      .from("saved_items")
      .select("id")
      .eq("user_id", me)
      .eq("target_type", targetType)
      .eq("target_id", targetId)
      .maybeSingle();
    if (existing) {
      await supabase.from("saved_items").delete().eq("id", existing.id);
      return false;
    }
    await supabase.from("saved_items").insert({ user_id: me, target_type: targetType, target_id: targetId });
    return true;
  },

  async fetchSavedItems(userId: string): Promise<Array<{ id: string; target_type: string; target_id: string; created_at: string }>> {
    const { data } = await supabase
      .from("saved_items")
      .select("id,target_type,target_id,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    return (data as any[]) ?? [];
  },

  async toggleLikePost(postId: string): Promise<void> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return;
    const { data: existing } = await supabase
      .from("likes")
      .select("id")
      .eq("user_id", me)
      .eq("target_type", "post")
      .eq("target_id", postId)
      .maybeSingle();
    if (existing) {
      await supabase.from("likes").delete().eq("id", existing.id);
    } else {
      await supabase.from("likes").insert({ user_id: me, target_type: "post", target_id: postId });
    }
  },

  async fetchNotifications(userId: string): Promise<
    Array<{ id: string; type: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string; actor?: { display_name: string | null } | null }>
  > {
    const { data } = await supabase
      .from("notifications")
      .select("id,type,title,body,link,read,created_at,actor:profiles(display_name)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(60);
    return (data as any[]) ?? [];
  },

  async markNotificationsRead(userId: string): Promise<void> {
    await supabase.from("notifications").update({ read: true }).eq("user_id", userId).eq("read", false);
  },

  async markNotificationRead(id: string): Promise<void> {
    await supabase.from("notifications").update({ read: true }).eq("id", id);
  },

  async fetchUser(id: string): Promise<{ id: string; display_name: string; handle: string; avatar_url: string | null; kennel_name: string | null; bio: string | null; role: string } | null> {
    const { data } = await supabase
      .from("profiles")
      .select("id,display_name,handle,avatar_url,kennel_name,bio,role")
      .eq("id", id)
      .maybeSingle();
    return (data as any) ?? null;
  },

  async fetchUserDogs(userId: string): Promise<DogView[]> {
    const { data } = await supabase
      .from("dogs")
      .select(
        `id,name,breed_text,breed_id,sex,birth_date,age_text,size,coat,color,temperament,description,registration_number,facebook,instagram,website,public,breeding_status,breeding_fee_cents,is_stud,is_breeding_female,health_verified,microchipped,availability`
      )
      .eq("owner_id", userId)
      .eq("public", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    return (data as unknown as DogView[]) ?? [];
  },

  async fetchFeedPosts(limit = 30): Promise<
    Array<{
      id: string;
      text?: string;
      created_at: string;
      hidden: boolean;
      like_count: number;
      comment_count: number;
      author?: { id?: string; display_name?: string | null; handle?: string | null; avatar_url?: string | null };
      likes: Array<{ user_id: string }>;
    }>
  > {
    const { data } = await supabase
      .from("posts")
      .select("id,text,created_at,hidden,like_count,comment_count,author:profiles!posts_author_id_fkey(id,display_name,handle,avatar_url),likes(id,user_id)")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data as any[]) ?? [];
  },

  /**
   * Publish to the community timeline (the Discover feed). The same canonical
   * `posts` row the website writes, so a post made here appears everywhere.
   * Pass `mediaUrl` (from the shared upload pipeline) to attach a photo.
   */
  async createPost(text: string, mediaUrl?: string | null): Promise<{ error: string | null }> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return { error: "Not signed in" };
    const body = text.trim();
    if (!body && !mediaUrl) return { error: "Write something or add a photo first." };

    const { data: row, error } = await supabase
      .from("posts")
      .insert({ author_id: me, text: body || null, kind: mediaUrl ? "photo" : "text" })
      .select("id")
      .single();
    if (error) return { error: error.message };

    if (mediaUrl && row?.id) {
      const { error: mediaError } = await supabase
        .from("post_media")
        .insert({ post_id: row.id, kind: "photo", url: mediaUrl });
      if (mediaError) return { error: mediaError.message };
    }
    return { error: null };
  },

  async toggleFollowUser(targetId: string): Promise<void> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return;
    const { data: existing } = await supabase
      .from("follows")
      .select("id")
      .eq("follower_id", me)
      .eq("following_type", "user")
      .eq("following_id", targetId)
      .maybeSingle();
    if (existing) {
      await supabase.from("follows").delete().eq("id", existing.id);
    } else {
      await supabase.from("follows").insert({ follower_id: me, following_type: "user", following_id: targetId });
    }
  },

  /**
   * Comments on a post — the same canonical `comments` rows the website uses.
   * `posts.comment_count` is maintained by a database trigger, so the count on
   * the card and the length of this list always agree, on every client.
   */
  async fetchPostComments(postId: string): Promise<
    Array<{
      id: string;
      created_at: string;
      text: string;
      author_id: string;
      author: { display_name: string | null; handle: string | null; avatar_url: string | null } | null;
    }>
  > {
    const { data } = await supabase
      .from("comments")
      .select("id,created_at,text,author_id,author:profiles!comments_author_id_fkey(display_name,handle,avatar_url)")
      .eq("post_id", postId)
      .eq("hidden", false)
      .order("created_at", { ascending: true })
      .limit(200);
    return (data as any[]) ?? [];
  },

  async addComment(postId: string, text: string): Promise<{ error: string | null }> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return { error: "Not signed in" };
    const { error } = await supabase
      .from("comments")
      .insert({ post_id: postId, author_id: me, text: text.trim() });
    return { error: error?.message ?? null };
  },

  async deleteComment(commentId: string): Promise<{ error: string | null }> {
    // RLS permits the author (or an admin) to delete a comment.
    const { error } = await supabase.from("comments").delete().eq("id", commentId);
    return { error: error?.message ?? null };
  },

  /** Reviews for a member, plus the server-computed reputation aggregate. */
  async fetchReviews(subjectId: string): Promise<
    Array<{
      id: string;
      created_at: string;
      author_id: string;
      rating: number;
      text: string;
      verified_interaction: boolean;
      author: { display_name: string | null; handle: string | null; avatar_url: string | null } | null;
    }>
  > {
    const { data } = await supabase
      .from("reviews")
      .select("id,created_at,author_id,rating,text,verified_interaction,author:profiles!reviews_author_id_fkey(display_name,handle,avatar_url)")
      .eq("subject_id", subjectId)
      .eq("status", "visible")
      .order("created_at", { ascending: false })
      .limit(100);
    return (data as any[]) ?? [];
  },

  async fetchReputation(subjectId: string): Promise<{ count: number; average: number } | null> {
    const { data, error } = await supabase.rpc("user_reputation", { p_user_id: subjectId });
    if (error) return null;
    return (data as any) ?? null;
  },

  /**
   * Create or update the caller's review of a member. One review per reviewer
   * per subject is enforced by a unique constraint; status and
   * `verified_interaction` are server-controlled and cannot be set here.
   */
  async saveReview(subjectId: string, rating: number, text: string): Promise<{ error: string | null }> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return { error: "Not signed in" };
    if (me === subjectId) return { error: "You cannot review yourself." };

    const { data: existing } = await supabase
      .from("reviews")
      .select("id")
      .eq("subject_id", subjectId)
      .eq("author_id", me)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase.from("reviews").update({ rating, text }).eq("id", existing.id);
      return { error: error?.message ?? null };
    }

    const { error } = await supabase.from("reviews").insert({
      subject_id: subjectId,
      author_id: me,
      rating,
      text,
      status: "visible",
    });
    return { error: error?.message ?? null };
  },

  async reportTarget(
    targetType: "user" | "dog" | "listing" | "post" | "comment" | "review" | "message" | "breeder" | "breed",
    targetId: string,
    category: string,
    description?: string,
  ): Promise<{ error: string | null }> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return { error: "Not signed in" };
    const { error } = await supabase.from("reports").insert({
      reporter_id: me,
      target_type: targetType,
      target_id: targetId,
      category,
      description: description ?? null,
    });
    return { error: error?.message ?? null };
  },

  async fetchMySubscription(userId: string): Promise<{ status?: string; plan?: string; current_period_end?: string | null } | null> {
    const { data } = await supabase
      .from("subscriptions")
      .select("status,plan,current_period_end")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as any) ?? null;
  },

  /**
   * Admin: the user roster, including `email` / `banned` / `suspended_until`.
   *
   * Those columns are not granted to client roles (PII / moderation state), so
   * the list is fetched through the shared web API, which verifies `is_admin()`
   * against the caller's own Bearer token before reading with the service role.
   */
  async fetchAdminUsers(): Promise<
    Array<{ id: string; display_name: string; handle: string; email: string; role: string; banned: boolean; suspended_until: string | null; created_at: string }>
  > {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (!token || !webUrl) return [];
    try {
      const res = await fetch(`${webUrl}/api/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { users?: Array<{ id: string; display_name: string; handle: string; email: string; role: string; banned: boolean; suspended_until: string | null; created_at: string }> };
      return json.users ?? [];
    } catch {
      return [];
    }
  },

  /** Admin: suspend / ban / restore an account (server-authorized + audited). */
  async moderateUser(userId: string, action: "ban" | "suspend" | "restore"): Promise<{ ok: boolean; error?: string }> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (!token || !webUrl) return { ok: false, error: "Not signed in." };
    try {
      const res = await fetch(`${webUrl}/api/admin/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId, action }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: json.error ?? "Could not update that account." };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not reach BreedHub." };
    }
  },

  /** Ambassador: Stripe Connect onboarding via the shared web API. */
  async startConnectOnboarding(): Promise<string | null> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (!token || !webUrl) return null;
    try {
      const res = await fetch(`${webUrl}/api/stripe/connect`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json.url ?? null;
    } catch {
      return null;
    }
  },

  /**
   * Initialise the signed-in account on the shared backend (profile + referral
   * codes + referral attribution). Identity comes from the Bearer token, so the
   * same call works from any of the four apps.
   */
  async provisionAccount(name?: string, referralToken?: string | null): Promise<{ ok: boolean; error?: string }> {
    const token = await currentAccessToken();
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (!token || !webUrl) return { ok: false, error: "Not signed in." };
    try {
      const res = await fetch(`${webUrl}/api/auth/entitlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: name ?? null, referralToken: referralToken ?? null }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: json.error ?? "Could not finish account setup." };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not reach BreedHub." };
    }
  },

  /**
   * Redeem a role invitation (the Ambassador app's dedicated onboarding step).
   * The backend provisions the Ambassador role, permanent complimentary Breeder
   * access, the Ambassador profile, referral infrastructure, and Stripe Connect
   * state — never the client.
   */
  async claimRoleEnrollment(token: string): Promise<{ ok: boolean; role?: string; error?: string }> {
    const accessToken = await currentAccessToken();
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (!accessToken || !webUrl) return { ok: false, error: "You must be signed in." };
    try {
      const res = await fetch(`${webUrl}/api/provisioning/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ token }),
      });
      const json = (await res.json().catch(() => ({}))) as { role?: string; error?: string };
      if (!res.ok) return { ok: false, error: json.error ?? "Could not activate this invitation." };
      return { ok: true, role: json.role };
    } catch {
      return { ok: false, error: "Could not reach BreedHub." };
    }
  },

  /**
   * Server-computed referral standing (qualifying count, progress toward the
   * next earned free month, reward ledger). Falls back to direct reads if the
   * web API is unreachable so the screen still renders an empty state.
   */
  async fetchReferralProgram(userId: string): Promise<ReferralProgram | null> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
    if (token && webUrl) {
      try {
        const res = await fetch(`${webUrl}/api/referral/program`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) return (await res.json()) as ReferralProgram;
      } catch {
        // fall through to the direct query below
      }
    }
    const { data: refs } = await supabase
      .from("referrals")
      .select("qualifying,conversion_state,kind")
      .eq("ambassador_id", userId);
    const rows = (refs as Array<{ qualifying: boolean; conversion_state: string; kind: string }> | null) ?? [];
    const { data: codes } = await supabase
      .from("referral_codes")
      .select("code,kind")
      .eq("user_id", userId)
      .eq("active", true);
    return {
      user_id: userId,
      threshold: REFERRAL_REWARD_THRESHOLD,
      reward_days: REFERRAL_REWARD_DAYS,
      total_referrals: rows.length,
      qualifying_referrals: rows.filter((r) => r.qualifying).length,
      converted_referrals: rows.filter((r) => r.conversion_state === "converted").length,
      remaining_to_next_reward: 0,
      free_months_earned: 0,
      promotional_until: null,
      codes: ((codes as Array<{ code: string; kind: string }> | null) ?? []).map((c) => ({
        code: c.code,
        kind: c.kind === "promo" ? "promo" : "standard",
      })),
      rewards: [],
    };
  },

  async fetchConnectState(userId: string): Promise<{ status: string; onboarding_complete: boolean } | null> {
    const { data } = await supabase
      .from("stripe_connect_accounts")
      .select("status,onboarding_complete")
      .eq("user_id", userId)
      .maybeSingle();
    return (data as any) ?? null;
  },

  async startMessage(recipientId: string, text?: string, contextType?: string | null, contextId?: string | null): Promise<{ conversationId: string; messageId?: string } | null> {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user?.id;
    if (!me) return null;

    // Use the shared backend function so conversations created from any
    // interface are identical (find-or-create 1:1 with context preserved).
    const { data: convId, error } = await supabase.rpc("ensure_conversation", {
      p_recipient: recipientId,
      p_context_type: contextType ?? "general",
      p_context_id: contextId ?? null,
    });
    if (error || !convId) {
      // Fall back to the shared web API route.
      const webUrl = process.env.EXPO_PUBLIC_WEB_APP_URL;
      const token = data.session?.access_token;
      if (!webUrl || !token) return null;
      try {
        const res = await fetch(`${webUrl}/api/mobile-messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ recipientId, text, contextType, contextId }),
        });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    }

    let messageId: string | undefined;
    if (text?.trim()) {
      await api.sendMessage(convId, text);
    }
    return { conversationId: convId, messageId };
  },

  async fetchConversations(): Promise<ConversationListView[]> {
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user?.id;
    if (!me) return [];

    const { data: mine } = await supabase
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", me);
    const ids = (mine ?? []).map((p) => p.conversation_id);
    if (!ids.length) return [];

    const [convRes, partRes, msgRes, unreadRes] = await Promise.all([
      supabase
        .from("conversations")
        .select("id, context_type, context_id, last_message_at")
        .in("id", ids)
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      supabase
        .from("conversation_participants")
        .select("conversation_id, user_id, profile:profiles(id, display_name, handle, avatar_url)")
        .in("conversation_id", ids)
        .neq("user_id", me),
      supabase
        .from("messages")
        .select("conversation_id, text, created_at")
        .in("conversation_id", ids)
        .eq("hidden", false)
        .order("created_at", { ascending: false })
        .limit(400),
      supabase.rpc("unread_conversation_counts"),
    ]);

    const otherByConv = new Map<string, ConversationListView["other"]>();
    for (const p of (partRes.data ?? []) as any[]) {
      otherByConv.set(p.conversation_id, p.profile ?? null);
    }
    const lastByConv = new Map<string, string>();
    for (const m of (msgRes.data ?? []) as any[]) {
      if (!lastByConv.has(m.conversation_id)) lastByConv.set(m.conversation_id, m.text ?? "");
    }
    const unreadByConv = new Map<string, number>();
    for (const row of (unreadRes.data ?? []) as any[]) {
      unreadByConv.set(row.conversation_id, Number(row.unread ?? 0));
    }

    const convs = (convRes.data ?? []) as any[];
    const listingIds = convs
      .filter((c) => c.context_type === "listing" && c.context_id)
      .map((c) => c.context_id as string);
    const dogIds = convs
      .filter((c) => c.context_type === "dog" && c.context_id)
      .map((c) => c.context_id as string);

    const [listingRes, dogRes] = await Promise.all([
      listingIds.length
        ? supabase.from("marketplace_listings").select("id, title").in("id", listingIds)
        : Promise.resolve({ data: [] as any[] }),
      dogIds.length
        ? supabase.from("dogs").select("id, name").in("id", dogIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const listingTitles = new Map<string, string>((listingRes.data ?? []).map((l: any) => [l.id, l.title]));
    const dogNames = new Map<string, string>((dogRes.data ?? []).map((d: any) => [d.id, d.name]));

    return convs.map((c) => ({
      id: c.id,
      context_type: c.context_type,
      last_message_at: c.last_message_at,
      last_message: lastByConv.get(c.id) ?? "No messages yet",
      unread: unreadByConv.get(c.id) ?? 0,
      other: otherByConv.get(c.id) ?? null,
      context_label:
        c.context_type === "listing" && c.context_id
          ? (listingTitles.get(c.context_id) ?? null)
          : c.context_type === "dog" && c.context_id
            ? (dogNames.get(c.context_id) ?? null)
            : c.context_type === "breeding_inquiry"
              ? "Breeding inquiry"
              : null,
    }));
  },

  async fetchUnreadMessageCount(): Promise<number> {
    const { data } = await supabase.rpc("unread_conversation_counts");
    return ((data ?? []) as any[]).reduce((sum, row) => sum + Number(row.unread ?? 0), 0);
  },

  /**
   * Read receipts are server-side: `messages` has no client UPDATE policy at
   * all, so a client cannot fake one. Returns true when the conversation was
   * marked read.
   */
  async markConversationRead(conversationId: string): Promise<boolean> {
    const { error } = await supabase.rpc("mark_conversation_read", { p_conversation: conversationId });
    return !error;
  },

  // ── Marketplace inquiries (buyer → breeder) ──────────────────────────────

  async sendMarketplaceInquiry(input: {
    breederId: string;
    listingId?: string | null;
    dogId?: string | null;
    litterId?: string | null;
    message: string;
    phone?: string | null;
  }): Promise<{ id: string; conversationId: string | null } | { error: string }> {
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user?.id;
    if (!me) return { error: "Please sign in again." };
    // The insert trigger links the canonical conversation; `status` is forced
    // to 'new' by the row-level policy.
    const { data, error } = await supabase
      .from("marketplace_inquiries")
      .insert({
        buyer_id: me,
        breeder_id: input.breederId,
        listing_id: input.listingId ?? null,
        dog_id: input.dogId ?? null,
        litter_id: input.litterId ?? null,
        message: input.message.trim(),
        phone: input.phone?.trim() || null,
      })
      .select("id, conversation_id")
      .single();
    if (error) return { error: error.message };
    return { id: data!.id, conversationId: data!.conversation_id };
  },

  async fetchSentMarketplaceInquiries(): Promise<MarketplaceInquiryView[]> {
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user?.id;
    if (!me) return [];
    const rows = await hydrateInquiries("buyer_id", me);
    return rows;
  },

  async fetchIncomingMarketplaceInquiries(): Promise<MarketplaceInquiryView[]> {
    const { data: session } = await supabase.auth.getSession();
    const me = session.session?.user?.id;
    if (!me) return [];
    return hydrateInquiries("breeder_id", me);
  },

  async updateMarketplaceInquiry(
    id: string,
    patch: { status?: MarketplaceInquiryStatus; breeder_note?: string | null },
  ): Promise<{ error: string | null }> {
    const { error } = await supabase.from("marketplace_inquiries").update(patch).eq("id", id);
    return { error: error?.message ?? null };
  },
};

/**
 * Load inquiries for one side and resolve the related profile / listing / dog /
 * litter records in batches (rather than depending on PostgREST foreign-key
 * hints, which are not part of the app contract).
 */
async function hydrateInquiries(
  column: "buyer_id" | "breeder_id",
  userId: string,
): Promise<MarketplaceInquiryView[]> {
  const { data: rows, error } = await supabase
    .from("marketplace_inquiries")
    .select("*")
    .eq(column, userId)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error || !rows?.length) return [];

  const counterpartIds = [
    ...new Set(rows.map((r) => (column === "buyer_id" ? r.breeder_id : r.buyer_id))),
  ];
  const listingIds = [...new Set(rows.map((r) => r.listing_id).filter(Boolean))] as string[];
  const dogIds = [...new Set(rows.map((r) => r.dog_id).filter(Boolean))] as string[];
  const litterIds = [...new Set(rows.map((r) => r.litter_id).filter(Boolean))] as string[];

  const [people, listings, dogs, litters] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, handle, avatar_url, kennel_name")
      .in("id", counterpartIds),
    listingIds.length
      ? supabase.from("marketplace_listings").select("id, title").in("id", listingIds)
      : Promise.resolve({ data: [] as any[] }),
    dogIds.length
      ? supabase.from("dogs").select("id, name").in("id", dogIds)
      : Promise.resolve({ data: [] as any[] }),
    litterIds.length
      ? supabase.from("litters").select("id, breed_text").in("id", litterIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const personById = new Map<string, any>((people.data ?? []).map((p: any) => [p.id, p]));
  const listingById = new Map<string, string>((listings.data ?? []).map((l: any) => [l.id, l.title]));
  const dogById = new Map<string, string>((dogs.data ?? []).map((d: any) => [d.id, d.name]));
  const litterById = new Map<string, string | null>((litters.data ?? []).map((l: any) => [l.id, l.breed_text]));

  return rows.map((r) => {
    let subjectLabel = "General inquiry";
    let subjectHref: string | null = null;
    if (r.listing_id) {
      subjectLabel = listingById.get(r.listing_id) ?? "A listing";
      subjectHref = `/listing/${r.listing_id}`;
    } else if (r.dog_id) {
      subjectLabel = dogById.get(r.dog_id) ?? "A dog";
      subjectHref = `/dog/${r.dog_id}`;
    } else if (r.litter_id) {
      subjectLabel = litterById.get(r.litter_id) ? `${litterById.get(r.litter_id)} litter` : "A litter";
    }
    const counterpartId = column === "buyer_id" ? r.breeder_id : r.buyer_id;
    return {
      ...r,
      counterpart: personById.get(counterpartId) ?? null,
      subject_label: subjectLabel,
      subject_href: subjectHref,
    } as MarketplaceInquiryView;
  });
}
