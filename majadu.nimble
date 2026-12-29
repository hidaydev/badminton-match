# Package metadata for the Majadu v2 backend.
#
# There is no Nimble dependency graph and no nimble.lock: exact versions are
# recorded in deps.lock and verified by ./task deps-check (docs/handbook/deps-format.md).
version       = "2.0.0"
author        = "Majadu"
description   = "Badminton community session, rating, and tournament backend"
license       = "MIT"

requires "nim >= 2.4.2 & < 2.5.0"

# Installed by hand into ~/.nimble/pkgs2; pinned again in deps.lock.
requires "nimcrypto == 0.7.3"
requires "webby == 0.2.1"
requires "crunchy == 0.1.11"
requires "nimsimd == 1.3.2"

# Commit pin: the release has no server-side binder (TECH-SPEC §4B).
requires "db_connector#29450a2063970712422e1ab857695c12d80112a6"

# Commit pin: qummy 0.15.1, the tag 0.15.1 commit (rejectHeaders for transport rejections).
requires "qummy#7654105c1c77b4e935b7fb2ffb3d4dc68959f612"

# Commit pin: qummy 0.15.1 deflates through this qippy commit (pure Nim, no zippy).
requires "qippy#2e9110652dea36ac2f4b7e111e152e3150ef3848"
