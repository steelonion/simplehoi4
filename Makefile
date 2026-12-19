.DEFAULT_GOAL := help
.PHONY: help start test check

help:
	@printf '%s\n' \
		'make start   启动游戏服务（可指定 HOST 和 PORT）' \
		'make test    运行全部自动化测试' \
		'make check   检查前后端和测试文件的 JavaScript 语法'

start:
	npm start

test:
	npm test

check:
	@for file in controllers/*.js engine/*.js public/*.js server/*.js test/*.js; do \
		node --check "$$file" || exit 1; \
	done
