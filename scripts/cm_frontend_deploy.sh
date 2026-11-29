#!/bin/bash
# Deploys the website (frontend) on the production host: pulls the checked-out branch, builds it in cm-frontend-build, stops the running
# server, swaps the folders and starts the new build. It stops with an error instead of going on when a step fails, and
# it checks at the end that the server that runs is the one just built.

export HOME=/home/pacs/bzl00/users/domain
export PATH=$HOME/bin:/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games
export NVM_DIR=/home/pacs/bzl00/users/domain/.nvm
source $NVM_DIR/nvm.sh

BRANCH=""
# Optional: the public address of the site, e.g. https://staging.example.org/. When set, the build id the site serves
# is compared with the one just built.
CHECK_URL=""
# How long to wait for the old server to end and for the new one to come up, in seconds.
WAIT_SECONDS=60

fail() {
  echo "FAILED: $*"
  exit 1
}

# The pids of this user's Next.js servers (the process names itself "next-server (vX.Y.Z)").
server_pids() {
  pgrep -u "$(id -u)" -f '^next-server' || true
}

# Waits until no server of this user runs; returns 1 when one is still running after WAIT_SECONDS.
wait_until_stopped() {
  local waited=0
  while [ -n "$(server_pids)" ]; do
    if [ "$waited" -ge "$WAIT_SECONDS" ]; then return 1; fi
    sleep 1
    waited=$((waited + 1))
  done
  return 0
}

cd $HOME/cm-frontend-build || fail "no folder $HOME/cm-frontend-build"
git stash
git stash drop
if [ -n "$BRANCH" ]; then
  git checkout "$BRANCH" || fail "git checkout $BRANCH"
fi
git pull
if [ $? -eq 0 ]; then
  echo "git pull: pulled updates from github"
else
  echo "git pull: failed"
  exit 1
fi
COMMIT=$(git rev-parse HEAD)
echo "building commit $COMMIT"

nvm use 26

npm ci

if [ $? -eq 0 ]; then
  echo "npm ci: packages updated"
else
  echo "npm ci: failed"
  exit 1
fi

NODE_ENV=production npm run build

if [ $? -eq 0 ]; then
  echo "npm run build: build complete"
else
  echo "npm run build: failed"
  exit 1
fi

NEW_BUILD_ID=$(cat .next/BUILD_ID 2>/dev/null) || fail "the build wrote no .next/BUILD_ID"
echo "new build id: $NEW_BUILD_ID"

cd ..

echo "stopping service"
monit stop frontend

# monit can report a failed stop and leave the old server running; the folders must not be swapped under it.
if ! wait_until_stopped; then
  echo "the old server is still running after monit stop: $(server_pids | tr '\n' ' ')"
  echo "ending it with SIGTERM"
  kill $(server_pids) 2>/dev/null
  if ! wait_until_stopped; then
    fail "the old server ($(server_pids | tr '\n' ' ')) did not stop; nothing was swapped, the old build still runs. Stop it by hand and run this script again."
  fi
fi
echo "the old server has stopped"

if [ ! -d cm-frontend-live ]; then
  echo "copying cm-frontend-build to cm-frontend-live"
  cp -Rp cm-frontend-build cm-frontend-live
fi

echo "renaming cm-frontend-live to cm-frontend-tmp"
mv cm-frontend-live cm-frontend-tmp || fail "mv cm-frontend-live cm-frontend-tmp"

echo "renaming cm-frontend-build to cm-frontend-live"
mv cm-frontend-build cm-frontend-live || fail "mv cm-frontend-build cm-frontend-live"

echo "starting service"
monit start frontend

echo "cm-frontend-tmp to cm-frontend-build"
mv cm-frontend-tmp cm-frontend-build || fail "mv cm-frontend-tmp cm-frontend-build"

# The new server must run from cm-frontend-live, and that folder must hold the build just made.
LIVE_DIR=$(cd cm-frontend-live && pwd -P)
waited=0
STARTED=""
while [ "$waited" -lt "$WAIT_SECONDS" ]; do
  for pid in $(server_pids); do
    if [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$LIVE_DIR" ]; then
      STARTED=$pid
    fi
  done
  if [ -n "$STARTED" ]; then break; fi
  sleep 1
  waited=$((waited + 1))
done
if [ -z "$STARTED" ]; then
  fail "no server runs from $LIVE_DIR after monit start (servers: $(server_pids | tr '\n' ' ')). Check monit status frontend."
fi
LIVE_BUILD_ID=$(cat cm-frontend-live/.next/BUILD_ID 2>/dev/null)
if [ "$LIVE_BUILD_ID" != "$NEW_BUILD_ID" ]; then
  fail "cm-frontend-live holds build $LIVE_BUILD_ID, not the new build $NEW_BUILD_ID"
fi
echo "the new server runs (pid $STARTED) from $LIVE_DIR, build $NEW_BUILD_ID"

if [ -n "$CHECK_URL" ]; then
  SERVED=""
  waited=0
  while [ "$waited" -lt "$WAIT_SECONDS" ]; do
    SERVED=$(curl -s --max-time 10 "$CHECK_URL" | grep -o '"buildId":"[^"]*"' | head -1 | cut -d'"' -f4)
    if [ "$SERVED" = "$NEW_BUILD_ID" ]; then break; fi
    sleep 2
    waited=$((waited + 2))
  done
  if [ "$SERVED" != "$NEW_BUILD_ID" ]; then
    fail "$CHECK_URL serves build '$SERVED', not the new build $NEW_BUILD_ID"
  fi
  echo "$CHECK_URL serves the new build"
fi

echo "done: commit $COMMIT, build $NEW_BUILD_ID"
