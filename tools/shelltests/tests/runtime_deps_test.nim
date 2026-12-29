# F-050: the runtime package step must never install a cached .deb with
# `dpkg -i`. The cache directory is writable by any user, and `dpkg -i` runs as
# root on whatever file it finds there; apt verifies a cached archive against
# the package lists before it installs it. The cache is used through apt only.

import std/[os, strutils, unittest]
import ../harness

suite "runtime-deps":
  test "a cached .deb set is installed through apt, never dpkg -i":
    let fixture = newFixture("runtime-deps-cache")
    defer: removeDir(fixture.root)
    createDir(fixture.root / "ops" / "ci")
    writeFile(fixture.root / "ops" / "ci" / "runtime-packages.txt", "libpcre3\n")
    let cache = fixture.root / "cache"
    createDir(cache)
    writeFile(cache / "libpcre3_2_amd64.deb", "fixture, not a package\n")
    let sudoLog = fixture.root / "sudo.log"
    # Linux is required for the step to run at all, and `timeout` is GNU-only,
    # so both are faked. Every package reads as missing, so the cache branch is
    # the one under test. Every sudo call fails, which ends the case quickly.
    fixture.installFake("uname", "#!/bin/sh\necho Linux\n")
    fixture.installFake("dpkg", "#!/bin/sh\nexit 1\n")
    fixture.installFake("timeout", "#!/bin/sh\nshift\nexec \"$@\"\n")
    fixture.installFake("sudo",
      "#!/bin/sh\necho \"$*\" >>'" & sudoLog & "'\nexit 1\n")
    discard fixture.runTask(@["runtime-deps"],
      extraEnv = @[("MAJADU_RUNTIME_DEPS_CACHE", cache)])
    check fileExists(sudoLog)
    let calls = readFile(sudoLog)
    check not calls.contains("dpkg")
    check calls.contains("--no-download")
