# ---- build ----
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- geo (TASK-481) ----
# DB-IP's free "IP to City Lite" location database (CC BY 4.0, "IP geolocation by DB-IP"), used by
# the site analytics to turn a visitor's IP into a country, region and town before the IP is thrown
# away (src/analytics/geo-db.ts). A stage of its own so that:
#  - ordinary code changes never re-download it (its cache depends only on the script and GEO_DAY);
#  - the runtime image gets just the unpacked file: the fetch uses Node's own fetch and zlib, so no
#    curl, apt step or .gz leftovers.
# GEO_DAY (YYYY-MM-DD) is passed by deploy-prod.yml as today's date. Keyed on the DAY, not the month:
# the script always succeeds (so a bad download never fails a build), which means a failed download,
# or last month's file on the 1st before DB-IP publishes the new one, is cached too. Keyed on the day,
# that lasts until the next day's first deploy at most, and there is at most one download a day.
# Left empty (a plain docker build) the script works the month out itself. It tries that month, then
# the one before, each within a time limit; if both fail it warns and the build carries on without
# the file, and the app then records visits without places. deploy-prod.yml then warns loudly.
# GEO_SKIP=1 (pr.yml's image check) skips the download entirely: an empty /geo, no 60 MB per PR.
FROM node:20-slim AS geo
WORKDIR /fetch
COPY scripts/fetch-geo-db.mjs ./
ARG GEO_DAY=
ARG GEO_SKIP=
RUN if [ -n "$GEO_SKIP" ]; then echo "geo: GEO_SKIP is set; building without the location database"; else node fetch-geo-db.mjs /geo "$GEO_DAY"; fi && mkdir -p /geo

# ---- runtime ----
FROM node:20-slim AS runtime
ENV NODE_ENV=production
# Profile pictures: sharp (native, libvips) makes the pictures organisers send. glibc gives each
# thread its own memory arena by default, which lets a native library's memory grow well past what
# it uses; two is plenty for one small task with 512 MB.
ENV MALLOC_ARENA_MAX=2

# TASK-423: the nightly backup (`npm run backup`) needs pg_dump and 7z.
#
# pg_dump MUST be at least the server's major version. RDS runs Postgres 16; Debian bookworm ships
# postgresql-client 15, which REFUSES to dump a 16 server ("aborting because of server version
# mismatch"). So this comes from the PostgreSQL project's own apt repo rather than Debian's. If
# RDS is ever moved to 17 this breaks, and the backup-failure alert is what catches it — there is
# no way to notice locally, because locally there is no RDS.
#
# p7zip gives AES-256 with encrypted headers (-mhe=on). Chosen over a bespoke encrypted blob so
# that the charity can open a backup with 7-Zip and a password, on any Windows machine, without a
# developer and without this codebase. A backup only its authors can read is a weak backup.
#
# Elf Detective School's share card (Plan 2c-2) is a picture drawn on the server, by sharp from an
# SVG, and a picture drawn on the server can only use the fonts the server has: node:20-slim has
# none, so without these every card would go out with no words on it. fontconfig is how sharp finds
# a font, and fonts-dejavu-core gives it DejaVu Sans and Serif for the card's words. pr.yml's image
# check asks fontconfig inside the built image for a sans serif font, and fails unless it is DejaVu.
#
# Placed before the npm install so it stays a cached layer that code changes do not invalidate.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg p7zip-full fontconfig fonts-dejavu-core \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
      -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-16 \
 && apt-get purge -y --auto-remove gnupg curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
# The location database from the geo stage above (TASK-481): after the npm install, so its monthly
# change does not redo the install, and before the app code, so a code change does not re-copy it.
COPY --from=geo /geo ./geo
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
# Stories DB migrations (My Story / TASK-B2): a SEPARATE `stories` database on the same
# RDS instance, migrated via `npm run migrate:stories` (-m migrations-stories) as a one-off
# ECS task in the staging deploy. Its own directory must ship in the image or the step fails
# with MODULE_NOT_FOUND at deploy time (guarded by test/unit/dockerfile-scripts-shipped).
COPY migrations-stories ./migrations-stories
# Demo-data seed (scripts/seed-demo.mjs), run as a one-off ECS task against a
# non-prod DB to populate the admin dashboard. Never invoked by CMD; it self-guards
# against NODE_ENV=production. Uses `pg` (a runtime dependency).
COPY scripts/seed-demo.mjs ./scripts/seed-demo.mjs
# Stories DB bootstrap (scripts/bootstrap-stories-db.mjs, My Story / TASK-B2): a one-off ECS
# task (`npm run bootstrap:stories`) that provisions the separate `stories` database + role
# before migrate:stories. Must ship in the image or the deploy step fails with MODULE_NOT_FOUND.
COPY scripts/bootstrap-stories-db.mjs ./scripts/bootstrap-stories-db.mjs
# Contact inbox (2026-07-10 spec): a SEPARATE `contact` database on the same RDS instance,
# migrated via `npm run migrate:contact` (-m migrations-contact) and provisioned by
# `npm run bootstrap:contact` (scripts/bootstrap-contact-db.mjs) as one-off ECS tasks. Both must
# ship in the image or the deploy step fails with MODULE_NOT_FOUND (as the stories bootstrap did).
COPY migrations-contact ./migrations-contact
COPY scripts/bootstrap-contact-db.mjs ./scripts/bootstrap-contact-db.mjs
# Static marketing site served by the app (TASK-005 / REQ-033): every served page,
# their shared assets, and the clean-URL rules. The site router resolves its root
# to /app (this WORKDIR) at runtime. Every .html the app serves must be here — the
# clean-URL pages (thank-you.html backs /donate/thank-you) AND gift-aid.html (the
# declaration-form template read by src/routes/api.ts). test/unit/dockerfile-site-assets
# guards this list against the served files so a new page can't ship a route with no file.
COPY index.html about.html donate.html contact.html supporters.html thank-you.html gift-aid.html portal.html privacy.html admin.html my-story.html hub.html set-password.html business-thank-you.html ball.html ball-terms.html ball-donate.html whats-on.html get-involved.html get-involved-drop-off-points.html get-involved-referrals.html get-involved-volunteer.html get-involved-business.html get-involved-schools.html get-involved-groups.html fundraise.html fundraiser.html fundraise-manage.html fundraise-join.html fundraise-tshirt.html fundraise-help.html fundraise-logos.html pledge.html fill-a-red-bag.html fill-thank-you.html newsletter.html workshop.html feedback.html 404.html sitemap.html _redirects ./
COPY assets ./assets
# TASK-332: stamp the commit into the image so the running service can say WHICH BUILD it is.
#
# Deliberately the LAST thing before the runtime declarations: an ARG that changes on every
# commit invalidates every layer below it, so it sits after all the COPYs to leave the build
# cache intact.
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA

EXPOSE 3000
USER node
CMD ["node", "dist/index.js"]
