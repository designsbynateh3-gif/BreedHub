#!/usr/bin/env bash
#
# Build the four BreedHub release APKs.
#
#   scripts/build-apks.sh                 # all four variants
#   scripts/build-apks.sh ADMIN           # one variant
#   CLEAN=1 scripts/build-apks.sh ADMIN   # force a full prebuild
#
# Each APK is verified before the script moves on:
#   * the application id matches the variant, and
#   * it is signed with the BreedHub release certificate, not the Android
#     debug certificate. A debug-signed "release" APK cannot be upgraded in
#     place, so the script fails rather than producing one.
#
# Keystore credentials are read from apps/mobile/credentials/keystore.env,
# which is gitignored.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE="$ROOT/apps/mobile"
CREDS="$MOBILE/credentials"

VARIANT_ARG="${1:-}"
CLEAN="${CLEAN:-0}"

declare -A PKG=(
  [BUYER]=com.breedhub.buyer
  [BREEDER]=com.breedhub.breeder
  [AMBASSADOR]=com.breedhub.ambassador
  [ADMIN]=com.breedhub.admin
)

ORDER=(BUYER BREEDER AMBASSADOR ADMIN)
if [[ -n "$VARIANT_ARG" && "$VARIANT_ARG" != "ALL" ]]; then
  ORDER=("$VARIANT_ARG")
fi

# ── credentials ──────────────────────────────────────────────────────────────
if [[ -f "$CREDS/keystore.env" ]]; then
  # shellcheck disable=SC1090
  set -a; source "$CREDS/keystore.env"; set +a
fi
if [[ -z "${BREEDHUB_KEYSTORE_PASSWORD:-}" ]]; then
  echo "ERROR: BREEDHUB_KEYSTORE_PASSWORD is not set (expected in $CREDS/keystore.env)." >&2
  echo "Refusing to build a release APK that would fall back to the debug keystore." >&2
  exit 1
fi
if [[ ! -f "$MOBILE/credentials/breedhub-release.jks" ]]; then
  echo "ERROR: release keystore not found at credentials/breedhub-release.jks" >&2
  exit 1
fi

# ── android sdk ──────────────────────────────────────────────────────────────
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$LOCALAPPDATA/Android/Sdk}}"
if [[ ! -d "$SDK" ]]; then
  echo "ERROR: Android SDK not found (looked in $SDK). Set ANDROID_HOME." >&2
  exit 1
fi
# Gradle resolves the SDK from ANDROID_HOME / ANDROID_SDK_ROOT (or a
# local.properties sdk.dir, which is generated and machine-specific). Export it
# from the path resolved above so the build works even when the caller's shell
# never set ANDROID_HOME.
export ANDROID_HOME="$SDK"
export ANDROID_SDK_ROOT="$SDK"

BT="$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1)"
AAPT="$(ls "$BT"/aapt2* 2>/dev/null | head -1)"
APKSIGNER="$(ls "$BT"/apksigner* 2>/dev/null | head -1)"
echo "SDK:          $SDK"
echo "build-tools:  $BT"

GRADLEW="gradlew"
[[ -f "$MOBILE/android/gradlew.bat" ]] && GRADLEW="gradlew.bat"

# ── build ────────────────────────────────────────────────────────────────────
built=()
for V in "${ORDER[@]}"; do
  if [[ -z "${PKG[$V]:-}" ]]; then
    echo "ERROR: unknown variant '$V' (expected BUYER|BREEDER|AMBASSADOR|ADMIN)" >&2
    exit 1
  fi

  echo ""
  echo "════════════════════════════════════════════════════════════"
  echo "  $V  ($(date +%H:%M:%S))"
  echo "════════════════════════════════════════════════════════════"

  export EXPO_PUBLIC_APP_VARIANT="$V"
  export NODE_ENV=production

  if [[ "$CLEAN" == "1" ]]; then
    ( cd "$MOBILE" && npx expo prebuild --platform android --clean --no-install )
  else
    # Incremental: keeps the native build outputs so later variants reuse the
    # compiled C++ from earlier ones. The package id is verified below, so a
    # stale native config cannot slip through.
    ( cd "$MOBILE" && npx expo prebuild --platform android --no-install )
  fi

  ( cd "$MOBILE/android" && ./"$GRADLEW" assembleRelease )

  APK_SRC="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
  APK_OUT="$ROOT/BreedHub-$V-release.apk"
  [[ -f "$APK_SRC" ]] || { echo "ERROR: expected APK not produced at $APK_SRC" >&2; exit 1; }
  cp "$APK_SRC" "$APK_OUT"

  # ── verify package id ─────────────────────────────────────────────────────
  actual_pkg="$("$AAPT" dump badging "$APK_OUT" 2>/dev/null | sed -n "s/^package: name='\([^']*\)'.*/\1/p" | head -1)"
  if [[ "$actual_pkg" != "${PKG[$V]}" ]]; then
    echo "ERROR: $APK_OUT is package '$actual_pkg' but $V should be '${PKG[$V]}'." >&2
    echo "The native project is out of sync — re-run with CLEAN=1." >&2
    exit 1
  fi
  echo "  package id  : $actual_pkg  ✓"

  # ── verify signer ─────────────────────────────────────────────────────────
  certs="$("$APKSIGNER" verify --print-certs "$APK_OUT" 2>/dev/null || true)"
  if [[ -z "$certs" ]]; then
    echo "ERROR: could not verify the signature of $APK_OUT" >&2
    exit 1
  fi
  if grep -qi "Android Debug" <<<"$certs"; then
    echo "ERROR: $APK_OUT is signed with the ANDROID DEBUG certificate." >&2
    echo "That is not a shippable release build." >&2
    exit 1
  fi
  signer="$(sed -n 's/.*certificate DN: *//p' <<<"$certs" | head -1)"
  echo "  signed by   : ${signer:-<see apksigner>}  ✓"
  echo "  size        : $(du -h "$APK_OUT" | cut -f1)"
  echo "  written to  : BreedHub-$V-release.apk"

  built+=("BreedHub-$V-release.apk")
done

echo ""
echo "Built ${#built[@]} APK(s):"
for f in "${built[@]}"; do echo "  $f"; done
