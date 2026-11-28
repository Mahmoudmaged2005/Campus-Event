#!/usr/bin/env bash
set -e

INFRA_FOLDER="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_FOLDER="$INFRA_FOLDER/../frontend"
BUCKET="campus-events-website"
REGION="${AWS_DEFAULT_REGION:-eu-central-1}"
API_NAME="campus-events-api"
STAGE="prod"

API_ID=$(aws apigateway get-rest-apis --query "items[?name=='$API_NAME'].id | [0]" --output text)
if [ "$API_ID" = "None" ] || [ -z "$API_ID" ]; then
  echo "The API does not exist yet. Run infra/api-setup.sh first."
  exit 1
fi
API_URL="http://localhost:4566/restapis/$API_ID/$STAGE/_user_request_/api"

echo "Creating bucket $BUCKET for the website"
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
    --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
fi

echo "Turning on website hosting"
aws s3api put-bucket-website --bucket "$BUCKET" \
  --website-configuration '{"IndexDocument":{"Suffix":"index.html"},"ErrorDocument":{"Key":"index.html"}}'

echo "Letting everyone read the website files"
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false
aws s3api put-bucket-policy --bucket "$BUCKET" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Sid\": \"PublicReadWebsite\",
    \"Effect\": \"Allow\",
    \"Principal\": \"*\",
    \"Action\": \"s3:GetObject\",
    \"Resource\": \"arn:aws:s3:::$BUCKET/*\"
  }]
}"

echo "Building the website for $API_URL"
cd "$FRONTEND_FOLDER"
VITE_API_URL="$API_URL" VITE_ON_S3=yes npx vite build --base ./ --outDir dist-website --emptyOutDir

echo "Uploading the website"
aws s3 sync dist-website "s3://$BUCKET" --delete --only-show-errors
aws s3 cp dist-website/index.html "s3://$BUCKET/index.html" \
  --content-type "text/html" --cache-control "no-cache" --only-show-errors

echo "Done. Open the website at:"
echo "http://localhost:4566/$BUCKET/index.html"
