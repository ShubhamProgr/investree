PYTHON ?= python3
FRONTEND_DIR = frontend
BACKEND_DIR = backend

.PHONY: help install backend frontend test train predict refresh deploy clean

help:
	@echo "Investree targets:"
	@echo "  install   Install backend and frontend dependencies"
	@echo "  backend   Run the Flask API on :5000"
	@echo "  frontend  Run the Next.js dev server on :3000"
	@echo "  test      Run backend tests"
	@echo "  train     Train the Random Forest model from stored data"
	@echo "  predict   Generate predictions from the trained model"
	@echo "  refresh   Download data, train if needed, and predict"
	@echo "  deploy    Build and deploy the AWS SAM stack"

install:
	cd $(BACKEND_DIR) && $(PYTHON) -m pip install -r requirements.txt
	cd $(FRONTEND_DIR) && npm install

backend:
	cd $(BACKEND_DIR) && $(PYTHON) app.py

frontend:
	cd $(FRONTEND_DIR) && npm run dev

test:
	cd $(BACKEND_DIR) && $(PYTHON) -m pytest -q

train:
	cd $(BACKEND_DIR) && $(PYTHON) -m investree.ml.train

predict:
	cd $(BACKEND_DIR) && $(PYTHON) -m investree.ml.predict

refresh:
	cd $(BACKEND_DIR) && $(PYTHON) -m investree.jobs.refresh

deploy:
	cd infra && ./deploy.sh

clean:
	rm -rf $(BACKEND_DIR)/.data $(BACKEND_DIR)/.pytest_cache $(FRONTEND_DIR)/.next
