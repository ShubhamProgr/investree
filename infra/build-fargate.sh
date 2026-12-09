#!/usr/bin/env bash
# Build and push the optional Fargate batch image to Amazon ECR.
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-us-east-1}"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
REPO="investree-engine"

aws ecr describe-repositories --repository-names "$REPO" --region "$REGION" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "$REPO" --region "$REGION" >/dev/null

IMAGE_URI="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/${REPO}:latest"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
docker build -f infra/ecs/Dockerfile -t "$IMAGE_URI" .
docker push "$IMAGE_URI"

echo
echo "Redeploy with the image and Fargate enabled:"
echo "  sam deploy --parameter-overrides EnableFargate=true ContainerImage=${IMAGE_URI}"
