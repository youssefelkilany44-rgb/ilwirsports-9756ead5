#!/usr/bin/env bash
# Local disposable PostgreSQL only. Reuse the frozen canonical-event harness
# without changing its bytes; its EXIT cleanup remains active through this file.
set -euo pipefail
[[ "${ILWIR_ISOLATED_PG_APPROVED:-}" == 1 ]] || { echo "Requires explicit isolated disposable PostgreSQL approval." >&2; exit 1; }
receipt_script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$receipt_script_dir/test-omnicommerce-free-reward-events-native-pg.sh" ]] || {
  echo 'Missing reviewed canonical-event native harness.' >&2; exit 1;
}
source "$receipt_script_dir/test-omnicommerce-free-reward-events-native-pg.sh"
source "$receipt_script_dir/test-omnicommerce-free-reward-receipt-native.additions.sh"
echo "Combined canonical-event and own-account receipt checks passed: $checks"
