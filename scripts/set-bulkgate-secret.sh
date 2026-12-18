#!/usr/bin/env bash
# Put BulkGate's API credentials into a stage's `nextservice/bulkgate` secret
# (src/lib/bulkgate.ts; CDK makes the secret, this fills it). They are typed
# at the prompt, the token hidden, and handed to the AWS CLI on stdin: never
# on a command line, so they reach neither the shell history nor a screen.
# The app picks them up within 10 minutes, no deploy or build needed.
#
#   scripts/set-bulkgate-secret.sh              # staging (eu-central-1)
#   scripts/set-bulkgate-secret.sh production   # production (eu-south-1)
#
# Then check them with: npx tsx scripts/send-test-sms.ts --send
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-staging}" in
  staging) region=eu-central-1 ;;
  production) region=eu-south-1 ;;
  *) echo "usage: $0 [staging|production]" >&2; exit 1 ;;
esac

export AWS_CONFIG_FILE="$PWD/.aws/config"
export AWS_SHARED_CREDENTIALS_FILE="$PWD/.aws/credentials"
export AWS_PROFILE="${AWS_PROFILE:-nextservice}"

echo "BulkGate → nextservice/bulkgate in $region"
read -r -p "Application ID: " app_id
read -r -s -p "Application token (δεν φαίνεται όσο το γράφεις): " app_token
echo
read -r -p "Το κινητό σου, για τις δοκιμές (+30…): " test_to

if [[ -z "$app_id" || -z "$app_token" ]]; then
  echo "Λείπει το Application ID ή το token: δεν άλλαξε τίποτα." >&2
  exit 1
fi

jq -n --arg i "$app_id" --arg t "$app_token" --arg m "$test_to" \
  '{applicationId: $i, applicationToken: $t, testRecipient: $m}' |
  aws secretsmanager put-secret-value --region "$region" \
    --secret-id nextservice/bulkgate --secret-string file:///dev/stdin >/dev/null

unset app_token
echo "Έτοιμο: τα στοιχεία είναι στο $region."
