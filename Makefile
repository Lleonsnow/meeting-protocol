SHELL := /bin/bash
.DEFAULT_GOAL := help

NVM := $(or $(NVM_DIR),$(HOME)/.nvm)/nvm.sh
NODE := if [ -s "$(NVM)" ]; then . "$(NVM)" && nvm use --silent || { echo "Установите Node.js: nvm install"; exit 1; }; fi;
DEPS := node_modules/.package-lock.json

PORT ?= 3000
RUNS ?= 3

.PHONY: help install dev start build lint typecheck test format format-check check e2e smoke eval

help: ## Список команд
	@grep -hE '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

$(DEPS): package.json package-lock.json
	@$(NODE) npm ci
	@touch $@

.env.local:
	@cp .env.example $@
	@echo "Создан .env.local. Задайте в нём LLM_API_KEY."

install: $(DEPS) .env.local ## Зависимости и .env.local

dev: install ## Dev-сервер (PORT=3000)
	@$(NODE) npm run dev -- -p $(PORT)

build: $(DEPS) ## Production-сборка
	@$(NODE) npm run build

start: install build ## Сборка и production-сервер (PORT=3000)
	@$(NODE) npm run start -- -p $(PORT)

lint: $(DEPS) ## ESLint
	@$(NODE) npm run lint

typecheck: $(DEPS) ## Проверка типов
	@$(NODE) npm run typecheck

test: $(DEPS) ## Модульные тесты (FILE=путь для одного файла)
	@$(NODE) npm test -- $(FILE)

format: $(DEPS) ## Prettier: исправить
	@$(NODE) npm run format

format-check: $(DEPS) ## Prettier: проверить
	@$(NODE) npm run format:check

check: lint typecheck test format-check build ## Все проверки, кроме E2E

e2e: $(DEPS) ## Playwright в Chromium
	@$(NODE) npx playwright install chromium && npm run e2e

smoke: install ## Три платных запроса к модели
	@$(NODE) npm run smoke

eval: install ## Платная проверка качества (CASE=имя RUNS=3)
	@$(NODE) npm run eval -- --runs $(RUNS) $(if $(CASE),--case $(CASE))
