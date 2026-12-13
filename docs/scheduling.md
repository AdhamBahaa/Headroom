# Running the sync on your own computer

Use this for the Obsidian destination, or if you'd rather not use GitHub. The
sync runs whenever your computer is awake; plays from while it was asleep are
picked up next time (with Spotify, only the last 50).

First find the full path to `node` and to your copy of headroom:

```bash
which node      # e.g. /opt/homebrew/bin/node
pwd             # run inside the headroom folder
```

## macOS (launchd)

Save this as `~/Library/LaunchAgents/com.headroom.sync.plist`, replacing
the two paths:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.headroom.sync</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/node</string>
    <string>src/cli/sync.js</string>
  </array>
  <key>WorkingDirectory</key><string>/Users/you/headroom</string>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>/tmp/headroom.log</string>
  <key>StandardErrorPath</key><string>/tmp/headroom.log</string>
</dict>
</plist>
```

Then load it:

```bash
launchctl load ~/Library/LaunchAgents/com.headroom.sync.plist
tail -f /tmp/headroom.log     # watch it run
```

To stop: `launchctl unload ~/Library/LaunchAgents/com.headroom.sync.plist`.

If your vault is in iCloud or Documents, macOS may ask to allow `node` access
the first time.

## Linux (cron)

```bash
crontab -e
```

Add (with your paths):

```
0 * * * * cd /home/you/headroom && /usr/bin/node src/cli/sync.js >> /tmp/headroom.log 2>&1
```

## Windows (Task Scheduler)

In PowerShell, inside the headroom folder:

```powershell
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument "src\cli\sync.js" -WorkingDirectory (Get-Location)
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName "headroom" -Action $action -Trigger $trigger
```

To stop: `Unregister-ScheduledTask -TaskName "headroom"`.
