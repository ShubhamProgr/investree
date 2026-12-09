# Build from the repository root:
#   docker build -f infra/ecs/Dockerfile -t investree-engine .
# Push the image to ECR, then pass its URI as the ContainerImage parameter.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend/ /app/

CMD ["python", "-m", "investree.jobs.refresh"]
