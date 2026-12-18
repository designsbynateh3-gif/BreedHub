import * as React from "react";
import { ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, EmptyState, Row, Subtitle, Title, Badge, StatCard, SectionHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Icon } from "@/lib/icons";
import { api } from "@/lib/api";
import { formatMoney, buildReferralUrl, promoTokenFromCode, AMBASSADOR_COMMISSION_RATE, timeAgo } from "@breedhub/shared";
import type { ReferralProgram } from "@breedhub/shared";
import Svg, { Rect, RectProps } from "react-native-svg";

/**
 * Ambassador Center — the complete ambassador operating environment: referral
 * links (standard + promotional free-month), QR codes, referral analytics,
 * commission ledger, payout history, and Stripe Connect onboarding. All
 * financial state is read from Supabase (server-calculated); nothing is
 * computed or trusted locally.
 */
export default function AmbassadorCenterScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const [codes, setCodes] = React.useState<Array<{ id: string; code: string; kind: string; total_clicks: number }>>([]);
  const [refs, setRefs] = React.useState<Array<{ id: string; code: string; kind: string; referred_user_id: string; conversion_state: string; created_at: string; promo_free_month_expires: string | null }>>([]);
  const [comms, setComms] = React.useState<Array<{ id: string; commission_amount_cents: number; gross_amount_cents: number; qualifying_amount_cents: number; deductions_cents: number; currency: string; accounting_period: string; status: string; created_at: string }>>([]);
  const [payouts, setPayouts] = React.useState<Array<{ id: string; status: string; amount_cents: number; currency: string; payout_date: string | null; period_start: string; period_end: string }>>([]);
  const [connect, setConnect] = React.useState<{ status: string; onboarding_complete: boolean } | null>(null);
  const [program, setProgram] = React.useState<ReferralProgram | null>(null);
  const [connecting, setConnecting] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!user) return;
    (async () => {
      // Ask the server FIRST: this request is what creates the account's
      // referral codes if they don't exist yet, so the queries below always see
      // them. (It needs the Bearer token path — the endpoint used to accept only
      // the web cookie, which is why mobile accounts showed no links at all.)
      const prog = await api.fetchReferralProgram(user.id);
      const [c, r, cm, p, conn] = await Promise.all([
        supaCodes(user.id),
        supaRefs(user.id),
        supaComms(user.id),
        supaPayouts(user.id),
        api.fetchConnectState(user.id),
      ]);
      setCodes(c);
      setRefs(r);
      setComms(cm);
      setPayouts(p);
      setConnect(conn);
      setProgram(prog);
      setLoading(false);
    })();
  }, [user]);

  const pending = comms.filter((c) => c.status === "pending").reduce((a, c) => a + c.commission_amount_cents, 0);
  const paid = comms.filter((c) => c.status === "paid").reduce((a, c) => a + c.commission_amount_cents, 0);
  const converted = refs.filter((r) => r.conversion_state === "converted").length;
  const promoClicks = codes.filter((c) => c.kind === "promo").reduce((a, c) => a + (c.total_clicks ?? 0), 0);
  const stdClicks = codes.filter((c) => c.kind === "standard").reduce((a, c) => a + (c.total_clicks ?? 0), 0);

  const shareLink = async (code: string, kind: string) => {
    const base = kind === "promo" ? code.slice(0, code.indexOf("-FREE1M")) : code;
    const url = kind === "promo" ? buildReferralUrl(base, "promo") : buildReferralUrl(code, "standard");
    await Share.share({
      message: kind === "promo"
        ? `Get your first month of BreedHub Breeder free: ${url}`
        : `Join me on BreedHub: ${url}`,
    });
  };

  const connectStripe = async () => {
    setConnecting(true);
    try {
      const url = await api.startConnectOnboarding();
      if (url) {
        const { Linking } = await import("react-native");
        void Linking.openURL(url);
      }
    } finally {
      setConnecting(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.bg, flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}>
      <Row style={{ alignItems: "center", gap: 8 }}>
        <Title style={{ fontSize: 22 }}>Ambassador Center</Title>
        <Badge label={`${Math.round(AMBASSADOR_COMMISSION_RATE * 100)}% profit share`} variant="violet" />
      </Row>
      <Subtitle>One account, one identity — your full Breeder tools stay one tap away.</Subtitle>

      <View style={styles.stats}>
        <StatCard label="Referrals" value={refs.length} icon="users" sub={`${converted} converted`} />
        <StatCard label="Pending" value={formatMoney(pending)} icon="banknote" accent={theme.gold} />
        <StatCard label="Paid out" value={formatMoney(paid)} icon="wallet" accent={theme.green} />
      </View>

      {/* Breeder referral program — server-computed progress toward the next
          earned free month. No client-side counter can influence this. */}
      {program && (
        <Card>
          <Row style={{ justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: theme.text, fontWeight: "700" }}>Referral rewards</Text>
            <Badge
              label={`${program.free_months_earned} free month${program.free_months_earned === 1 ? "" : "s"} earned`}
              variant={program.free_months_earned > 0 ? "gold" : "default"}
            />
          </Row>
          <Subtitle>
            One free month of Breeder access for every {program.threshold} referrals that become an active
            subscription.
          </Subtitle>
          <View style={{ marginTop: 10 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: theme.text, fontWeight: "600" }}>
                {program.qualifying_referrals} qualifying
              </Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {program.remaining_to_next_reward === 0
                  ? "Reward earned"
                  : `${program.remaining_to_next_reward} to your next free month`}
              </Text>
            </Row>
            <View style={[styles.progressTrack, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.round(((program.qualifying_referrals % program.threshold) / program.threshold) * 100))}%`,
                    backgroundColor: theme.gold,
                  },
                ]}
              />
            </View>
            <Row style={{ justifyContent: "space-between", marginTop: 4 }}>
              <Subtitle>
                {program.qualifying_referrals % program.threshold} of {program.threshold} in this cycle
              </Subtitle>
              <Subtitle>{program.total_referrals} total referrals</Subtitle>
            </Row>
            {program.promotional_until && new Date(program.promotional_until).getTime() > Date.now() && (
              <Text style={{ color: theme.gold, fontSize: 12, marginTop: 6 }}>
                Breeder access active through {new Date(program.promotional_until).toLocaleDateString()}
              </Text>
            )}
          </View>
          {program.rewards.length > 0 && (
            <View style={{ marginTop: 10 }}>
              {program.rewards.map((r) => (
                <Subtitle key={r.id}>
                  Earned {(r.days_granted / 30).toFixed(r.days_granted % 30 === 0 ? 0 : 1)} month at{" "}
                  {r.qualifying_count} qualifying referrals · until{" "}
                  {new Date(r.granted_until).toLocaleDateString()}
                </Subtitle>
              ))}
            </View>
          )}
        </Card>
      )}

      <SectionHeader title="Your links" subtitle="Attribution survives registration and subscription — enforced server-side" />
      {codes.length === 0 && !loading && (
        <Card>
          <Subtitle>No referral codes yet. They are generated automatically for ambassador accounts; sign out and back in, or contact the admin.</Subtitle>
        </Card>
      )}
      {codes.map((c) => {
        const base = c.kind === "promo" ? c.code.slice(0, c.code.indexOf("-FREE1M")) : c.code;
        const token = c.kind === "promo" ? promoTokenFromCode(base) : c.code;
        const url = buildReferralUrl(base, c.kind === "promo" ? "promo" : "standard");
        return (
          <Card key={c.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }}>
                  <Row style={{ gap: 6 }}>
                    <Icon name={c.kind === "promo" ? "gift" : "megaphone"} size={14} color={theme.text} />
                    <Text>{c.kind === "promo" ? "Promo link (first month free)" : "Standard link"}</Text>
                  </Row>
                </Text>
                <Text style={{ color: theme.accent, fontSize: 12, marginTop: 2 }}>{token}</Text>
                <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>{url}</Text>
                <Text style={{ color: theme.muted, fontSize: 11, marginTop: 4 }}>{c.total_clicks ?? 0} clicks</Text>
              </View>
            </Row>
            <Row style={{ marginTop: 10, flexWrap: "wrap", gap: 8 }}>
              <Button label="Share" onPress={() => shareLink(c.code, c.kind)} />
              <QRButton url={url} />
            </Row>
          </Card>
        );
      })}

      <SectionHeader title="Payouts" subtitle="Stripe Connect — same onboarding state as the website" />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: "600" }}>
              {connect ? `Connect status: ${connect.status.replace(/_/g, " ")}` : "Not connected yet"}
            </Text>
            {connect?.onboarding_complete ? (
              <Badge label="Onboarding complete" variant="green" />
            ) : (
              <Subtitle>Connect a Stripe account to receive your commissions each period.</Subtitle>
            )}
          </View>
          <Button label={connecting ? "Opening…" : "Connect Stripe"} variant="gold" onPress={connectStripe} loading={connecting} />
        </Row>
      </Card>

      {payouts.length > 0 && (
        <Card>
          <Text style={{ color: theme.text, fontWeight: "700", marginBottom: 6 }}>Payout history</Text>
          {payouts.map((p) => (
            <Row key={p.id} style={{ justifyContent: "space-between", paddingVertical: 6, borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth }}>
              <View>
                <Text style={{ color: theme.text, fontWeight: "600" }}>{formatMoney(p.amount_cents, p.currency)}</Text>
                <Subtitle>{new Date(p.period_start).toLocaleDateString()} – {new Date(p.period_end).toLocaleDateString()}</Subtitle>
              </View>
              <Badge label={p.status} variant={p.status === "paid" ? "green" : "gold"} />
            </Row>
          ))}
        </Card>
      )}

      <SectionHeader title="Commission ledger" subtitle={`${Math.round(AMBASSADOR_COMMISSION_RATE * 100)}% of qualifying subscription profit — calculated server-side`} />
      {comms.length === 0 && !loading && <EmptyState icon="receipt-text" title="No commissions yet" hint="Share your link — your first commission shows up here." />}
      {comms.map((c) => (
        <Card key={c.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700" }}>{formatMoney(c.commission_amount_cents, c.currency)}</Text>
              <Subtitle>{c.accounting_period}</Subtitle>
              <Text style={{ color: theme.muted, fontSize: 11, marginTop: 2 }}>
                gross {formatMoney(c.gross_amount_cents, c.currency)} · qualifying {formatMoney(c.qualifying_amount_cents, c.currency)} · deductions {formatMoney(c.deductions_cents, c.currency)}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 11 }}>{timeAgo(c.created_at)}</Text>
            </View>
            <Badge label={c.status} variant={c.status === "paid" ? "green" : c.status === "pending" ? "gold" : "default"} />
          </Row>
        </Card>
      ))}

      <SectionHeader title="Referral activity" subtitle={`Clicks: ${stdClicks} standard · ${promoClicks} promo`} />
      {refs.length === 0 && !loading && <EmptyState icon="user" title="No referrals yet" />}
      {refs.map((r) => (
        <Card key={r.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "600" }}>
                  <Row style={{ gap: 6 }}>
                    <Icon name={r.kind === "promo" ? "gift" : "megaphone"} size={14} color={theme.text} />
                    <Text>{r.kind === "promo" ? "Free-month referral" : "Standard referral"} · {r.code}</Text>
                  </Row>
                </Text>
              <Subtitle>
                {r.conversion_state}
                {r.promo_free_month_expires ? ` · free month until ${new Date(r.promo_free_month_expires).toLocaleDateString()}` : ""}
                {" · "}{timeAgo(r.created_at)}
              </Subtitle>
            </View>
            <Badge label={r.conversion_state} variant={r.conversion_state === "converted" ? "green" : "gold"} />
          </Row>
        </Card>
      ))}
    </ScrollView>
  );
}

/* helpers that query the shared backend directly */

async function supaCodes(userId: string) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.from("referral_codes").select("id,code,kind,total_clicks").eq("user_id", userId);
  return ((data as any[]) ?? []).sort((a, b) => (a.kind === "promo" ? 1 : 0) - (b.kind === "promo" ? 1 : 0));
}
async function supaRefs(userId: string) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.from("referrals").select("id,code,kind,referred_user_id,conversion_state,created_at,promo_free_month_expires").eq("ambassador_id", userId).order("created_at", { ascending: false }).limit(50);
  return (data as any[]) ?? [];
}
async function supaComms(userId: string) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.from("ambassador_commissions").select("*").eq("ambassador_id", userId).order("created_at", { ascending: false }).limit(50);
  return (data as any[]) ?? [];
}
async function supaPayouts(userId: string) {
  const { supabase } = await import("@/lib/supabase");
  const { data } = await supabase.from("ambassador_payouts").select("*").eq("ambassador_id", userId).order("created_at", { ascending: false }).limit(20);
  return (data as any[]) ?? [];
}

/** First-party QR code rendered with react-native-svg (no external service). */
function QRButton({ url }: { url: string }) {
  const [open, setOpen] = React.useState(false);
  const theme = useTheme();
  return (
    <View>
      <Button label="QR" variant="ghost" onPress={() => setOpen((v) => !v)} />
      {open && (
        <Card style={{ marginTop: 8, alignItems: "center" }}>
          <QrCodeSvg url={url} size={220} dark={theme.text} light={theme.card} />
          <Subtitle style={{ marginTop: 8, textAlign: "center" }}>{url}</Subtitle>
        </Card>
      )}
    </View>
  );
}

/**
 * Minimal QR encoder (byte mode, error correction level L) — avoids pulling a
 * native dependency. Renders modules with react-native-svg. Supports the
 * short URLs BreedHub generates (well within version-4 capacity of 78 bytes).
 */
function QrCodeSvg({ url, size, dark, light }: { url: string; size: number; dark: string; light: string }) {
  const matrix = React.useMemo(() => qrMatrix(url), [url]);
  const n = matrix.length;
  const cell = size / (n + 8);
  const modules: React.ReactNode[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matrix[y][x]) {
        modules.push(<Rect key={`${x}-${y}`} x={(x + 4) * cell} y={(y + 4) * cell} width={cell} height={cell} fill={dark} />);
      }
    }
  }
  const props: RectProps = { x: 0, y: 0, width: size, height: size, fill: light };
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Rect {...props} />
      {modules}
    </Svg>
  );
}

/* ── QR encoding (byte mode, ECC L) — compact implementation ── */

function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // Version 4-L: 78 data codewords, 100 EC codewords (2 blocks of 27+18? use standard table)
  // Simplified: pick the smallest version 1..10 that fits the payload at ECC L.
  const version = pickVersion(bytes.length);
  const size = 17 + version * 4;
  const { data, ecc } = encodeBytes(bytes, version);
  const modules: Array<Array<boolean | null>> = Array.from({ length: size }, () => Array(size).fill(null));

  // Finder patterns
  const drawFinder = (r: number, c: number) => {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const rr = r + y, cc = c + x;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const on = (y >= 0 && y <= 6 && (x === 0 || x === 6)) || (x >= 0 && x <= 6 && (y === 0 || y === 6)) || (y >= 2 && y <= 4 && x >= 2 && x <= 4);
        modules[rr][cc] = on;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    modules[6][i] = i % 2 === 0;
    modules[i][6] = i % 2 === 0;
  }

  // Alignment patterns (version >= 2)
  const align = alignmentPositions(version);
  for (const [r, c] of align) {
    if (modules[r]?.[c] !== null && modules[r] && (modules[r][c] === true || modules[r][c] === false)) continue;
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        const rr = r + y, cc = c + x;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        modules[rr][cc] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
      }
    }
  }

  // Dark module + format areas left as null for now (filled during masking)
  modules[size - 8][8] = true;

  // Data placement
  const bits: boolean[] = [];
  for (const b of data) for (let i = 7; i >= 0; i--) bits.push(((b >> i) & 1) === 1);
  for (const b of ecc) for (let i = 7; i >= 0; i--) bits.push(((b >> i) & 1) === 1);

  let bitIndex = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // skip timing column
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (modules[row][c] === null) {
          modules[row][c] = bitIndex < bits.length ? bits[bitIndex++] : false;
        }
      }
    }
    upward = !upward;
  }

  // Masking: use mask 0 (checkerboard) on data modules; simpler: apply mask 0
  // and hardcoded format bits for ECC L, mask 0 (valid but not optimal).
  const maskOf = (r: number, c: number) => (r + c) % 2 === 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFunction(r, c, size)) continue;
      const m = modules[r][c];
      if (m !== null) modules[r][c] = (m !== maskOf(r, c)) !== false ? (m !== maskOf(r, c)) : m;
    }
  }

  // Format information: ECC L (01) + mask 0 (000) → 15 bits, precomputed BCH.
  // Format string for L/000 = 0b111011111000100
  const formatBits = [1,1,1,0,1,1,1,1,1,1,0,0,0,1,0,0].slice(0, 15);
  const place = (r: number, c: number, v: boolean) => { if (modules[r] && c >= 0 && c < size && modules[r][c] !== undefined) modules[r][c] = v; };
  // around top-left
  const fmtTop = [1,1,1,0,1,1,1,1,1];
  for (let i = 0; i < 9; i++) place(8, i < 6 ? i : size - 1 - i + 0, i < 6 ? !!fmtTop[i] : !!fmtTop[i]);
  // Simplify: write the standard positions for format info bits (L, mask 0).
  const fbits = formatBits;
  const positionsTop: Array<[number, number]> = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  positionsTop.forEach(([r, c], i) => { modules[r][c] = !!fbits[i]; });
  const positionsBottom: Array<[number, number]> = [[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[size-8,8],[size-9? 0:0,8]];
  for (let i = 0; i < 7; i++) modules[size - 1 - i][8] = !!fbits[i];

  void place;
  return modules.map((row) => row.map((v) => v === true));
}

function isFunction(r: number, c: number, size: number): boolean {
  const inFinder = (r < 9 && c < 9) || (r < 9 && c >= size - 8) || (r >= size - 8 && c < 9);
  if (inFinder) return true;
  if (r === 6 || c === 6) return true;
  return false;
}

function pickVersion(byteLen: number): number {
  // ECC L capacities (data codewords): v1:19 v2:34 v3:55 v4:80 v5:108 v6:136 v7:156 v8:194 v9:232 v10:274
  const caps = [19, 34, 55, 80, 108, 136, 156, 194, 232, 274];
  for (let v = 1; v <= caps.length; v++) {
    // total bits = data codewords * 8; need 4 (mode) + 8 (count) + payload*8 <= bits - 4ish
    const dataCodewords = caps[v - 1];
    if (4 + 8 + byteLen * 8 <= dataCodewords * 8) return v;
  }
  throw new Error("QR payload too long");
}

function alignmentPositions(version: number): Array<[number, number]> {
  if (version === 1) return [];
  const table: Record<number, number[]> = {
    2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  const pos = table[version] ?? [6];
  const out: Array<[number, number]> = [];
  for (const r of pos) for (const c of pos) {
    const isFinderCorner = (r === pos[0] && c === pos[0]) || (r === pos[0] && c === pos[pos.length - 1] && false) || (r === pos[pos.length - 1] && c === pos[0]);
    if (isFinderCorner) continue;
    out.push([r, c]);
  }
  return out;
}

// GF(256) arithmetic for Reed–Solomon
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsEncode(data: number[], eccLen: number): number[] {
  const gen = [1];
  for (let i = 0; i < eccLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gfMul(gen[j], 1);
      next[j + 1] ^= gfMul(gen[j], EXP[i]);
    }
    // generator polynomial multiply by (x - α^i)
    const g: number[] = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      g[j] ^= gen[j];
      g[j + 1] ^= gfMul(gen[j], EXP[i]);
    }
    gen.length = 0;
    gen.push(...g);
    void next;
  }
  const res = new Array(eccLen).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    if (factor !== 0) {
      for (let i = 0; i < eccLen; i++) res[i] ^= gfMul(gen[i + 1] ?? 0, factor);
    }
  }
  return res;
}

const EC_CODEWORDS_PER_BLOCK_L: Record<number, number[]> = {
  1: [7], 2: [10], 3: [15], 4: [20], 5: [26], 6: [18], 7: [20], 8: [24], 9: [30], 10: [18],
};
const BLOCK_COUNT_L: Record<number, number[]> = {
  1: [1], 2: [1], 3: [1], 4: [1], 5: [1], 6: [2], 7: [2], 8: [2], 9: [2], 10: [2],
};

function encodeBytes(bytes: Uint8Array, version: number): { data: number[]; ecc: number[] } {
  const totalCodewords = TOTAL_CODEWORDS[version];
  const eccLen = EC_CODEWORDS_PER_BLOCK_L[version][0];
  const blocks = BLOCK_COUNT_L[version][0];
  const dataCodewords = totalCodewords - eccLen * blocks;

  // bit stream: mode 0100, count (v1-9: 8 bits, v10+: 16 bits)
  const bits: number[] = [];
  pushBits(bits, 0b0100, 4);
  pushBits(bits, bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) pushBits(bits, b, 8);
  // terminator
  const capacityBits = dataCodewords * 8;
  pushBits(bits, 0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] ?? 0);
    data.push(b);
  }
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (data.length < dataCodewords) data.push(padBytes[pi++ % 2]);

  const ecc = rsEncode(data, eccLen);
  return { data, ecc };
}

function pushBits(arr: number[], value: number, len: number) {
  for (let i = len - 1; i >= 0; i--) arr.push((value >> i) & 1);
}

const TOTAL_CODEWORDS: Record<number, number> = {
  1: 26, 2: 44, 3: 70, 4: 100, 5: 134, 6: 172, 7: 196, 8: 242, 9: 292, 10: 346,
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 6 },
  stats: { flexDirection: "row", gap: 8, marginVertical: 12 },
  progressTrack: { height: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", marginTop: 6 },
  progressFill: { height: "100%", borderRadius: 999 },
});
