# 00 · Prerequisites & Setup

> Unfamiliar names along the way? See the [Glossary](GLOSSARY.md). It compares each Java tool to its front-end/Node.js counterpart.

Goal: a working toolchain. Already checked on your Mac: **Java 21 ✅**, **Docker ✅**, **Homebrew ✅**. Still missing: **Maven**, **psql client**.

## 1. Java 21 (already installed)

```bash
java -version      # should print 21.x
```

🧠 **Why Java 21?** It is the current LTS most enterprises have moved to (from 8/11/17). It gives you records, pattern matching, `switch` expressions, text blocks, and **virtual threads** (Project Loom). Expect a question like "what did you use from Java 17/21?"

If you ever need several JDKs, install [SDKMAN](https://sdkman.io): `sdk install java 21-tem`.

## 2. Maven

```bash
brew install maven
mvn -v
```

Later we generate a **Maven Wrapper** (`./mvnw`) so the project pins its own Maven version. That's standard practice in CI/CD.

## 3. Docker + PostgreSQL client

Docker Desktop must be **running** (whale icon in the menu bar).

We run PostgreSQL inside Docker (chapter 01). For a terminal SQL client:

```bash
brew install libpq
brew link --force libpq   # puts psql on your PATH
psql --version
```

Optional GUI: **DBeaver** (free, `brew install --cask dbeaver-community`). Enterprises often use Oracle, and DBeaver works with both Oracle and Postgres.

🧠 **Why PostgreSQL and not Oracle?** Oracle XE in Docker is heavy, and the SQL concepts are the same (constraints, indexes, transactions, isolation, execution plans). Chapter 11 lists the Oracle differences worth knowing.

## 4. Postman

```bash
brew install --cask postman
```

## 5. Useful extras (optional)

```bash
brew install jq          # pretty-print JSON in terminal
brew install httpie      # nicer curl:  http :8080/actuator/health
```

## ✅ Checkpoint

```bash
java -version && mvn -v && docker info --format '{{.ServerVersion}}' && psql --version
```

All four print a version → go to [01 · Project bootstrap](01-project-bootstrap.md).
