#!/usr/bin/env bash
# Build and deploy the Investree AWS stack with AWS SAM.
# Requires: AWS CLI v2, SAM CLI, Docker (for --use-container), configured credentials.
set -euo pipefail
cd "$(dirname "$0")"

sam build --use-container
sam deploy --guided

echo
echo "After deployment, subscribe the alarm topic to your email:"
echo "  aws sns subscribe --topic-arn <AlarmTopicArn> --protocol email --notification-endpoint you@example.com"
