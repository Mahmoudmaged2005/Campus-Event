#!/usr/bin/env bash
set -e

REGION="${AWS_DEFAULT_REGION:-eu-central-1}"
ACCOUNT="000000000000"

queue_arn() {
  echo "arn:aws:sqs:$REGION:$ACCOUNT:$1"
}

connect_queue_to_function() {
  QUEUE_NAME="$1"
  FUNCTION_NAME="$2"
  QUEUE_ARN=$(queue_arn "$QUEUE_NAME")
  EXISTING=$(aws lambda list-event-source-mappings --function-name "$FUNCTION_NAME" \
    --event-source-arn "$QUEUE_ARN" --query 'EventSourceMappings[0].UUID' --output text)
  if [ "$EXISTING" != "None" ] && [ -n "$EXISTING" ]; then
    echo "$QUEUE_NAME is already connected to $FUNCTION_NAME"
    return
  fi
  echo "Connecting $QUEUE_NAME to $FUNCTION_NAME"
  aws lambda create-event-source-mapping --function-name "$FUNCTION_NAME" \
    --event-source-arn "$QUEUE_ARN" --batch-size 10 >/dev/null
}

connect_queue_to_function student-queue campus-student-queue
connect_queue_to_function notifications-queue campus-notifications-queue

echo "Done. Queue triggers:"
aws lambda list-event-source-mappings --query 'EventSourceMappings[].[EventSourceArn,FunctionArn,State]' --output text
