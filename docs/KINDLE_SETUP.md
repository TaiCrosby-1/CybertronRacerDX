# Kindle setup

Start to finish: identify the Kindle, jailbreak it, prove it can show the frame, then leave it
running. Plan on an evening.

> **Read this first.** The jailbreak facts below were last checked on 2026-12-22 against the
> KindleModding site's source and from the README files of the projects named. The jailbreak
> scene moves quickly, so follow the live guide at <https://kindlemodding.org> for the actual
> steps and treat this page as the map. The Dawn Patrol scripts themselves have been tested
> against the server with simulated Kindle commands, **not on a real Kindle**. The steps are
> ordered so that the first things you run cannot hurt anything.
>
> If anything goes wrong at any point: **hold the power button for about 40 seconds.** The Kindle
> reboots into its normal self. Nothing here starts automatically at boot.

## 1. Before you touch anything: stop updates

A Kindle that updates itself can close the door you are about to use.

1. Turn on **airplane mode** now. Leave it on until the storage is filled (step 4 below). Most
   jailbreaks, SpiderCat included, then need Wi-Fi **on**.
2. Note the model and firmware: **Settings > Device options > Device info**.
3. Find the exact model. Put the first characters of the serial number into the wizard at
   <https://kindlemodding.org/jailbreak-wizard.html>. Thin with a thicker grip on one side and
   page-turn buttons is an **Oasis**; flat and thin with no page-turn buttons, from around 2014, is a **Voyage**.
   A Paperwhite bought around 2021-2022 is most likely the **11th generation ("PW5", 6.8 inch, 1236 x 1648)**. The 10th generation
   ("PW4", 6 inch, 1072 x 1448) was sold until then too.
4. Fill the storage so that only 50 to 90 MB is free. A full Kindle cannot download an update
   once Wi-Fi comes on. Follow <https://kindlemodding.org/jailbreaking/prevent-auto-update/>.
   Its script does not work on the 11th generation; copy the dummy files over by hand instead.
   (SpringBreak is an exception: filler files can make it fail.) Delete the filler files, and
   any `update*.bin` in the Kindle's top folder, once the jailbreak is done.

### Using a Mac

A Mac is fine for all of this. One catch: 11th-generation and newer Kindles connect as MTP
devices, which macOS does not support, so **they never appear in Finder**. Use one of these to
copy files:

- [OpenMTP](https://openmtp.ganeshrvel.com) (free). Press refresh after plugging in.
- Amazon's Send to Kindle app for Mac, **Tools > USB File Manager**.

Only one program can talk to the Kindle at a time, so quit the other one, and calibre. A
10th-generation Paperwhite does appear in Finder as a normal drive. If nothing sees the
Kindle, suspect a charge-only cable first.

## 2. Back up, and know how to undo it

**Do this before the jailbreak.** With the Kindle plugged in and visible in Finder, run this in
Terminal from the project folder:

```sh
sh kindle/backup-mac.sh
```

It only reads from the Kindle. It copies everything on the USB drive into a dated folder in
Documents, compares every file, and must end with `BACKUP OK`. macOS may ask to let Terminal
access a removable volume; allow it. Keep the folder private: it is tied to your Amazon account.

That saves your files. It does **not** save Amazon's firmware, which is not visible over USB.
You do not need it to: Amazon publishes the official firmware, and reinstalling it is how the
jailbreak is removed. Download the file for your exact model now and keep it with the backup: search
Amazon's help for "Kindle E-Reader Software Updates", or use the links to Amazon's files in the
[KindleModding list](https://kindlemodding.org/firmware-and-flashing/downloading-updates.html).
**Do not put it on the Kindle yet**, or the Kindle may install it.

(On the Voyage and the first Oasis, a full image of the system partitions can also be made, but
only after jailbreaking and with older tools. Newer models use secure boot and cannot restore one.)

**To stop using the frame** (Kindle stays jailbroken, otherwise normal): hold power for about
40 seconds, plug in, delete the `dawnpatrol` folder and the three `Dawn Patrol` files in
`documents`. The frame changes nothing else.

**To remove the jailbreak completely.** The order matters; resetting first can leave the Kindle
on an "Update Failed" screen (recoverable, but annoying). From KindleModding's
[unjailbreaking guide](https://kindlemodding.org/jailbreaking/faq/unjailbreaking.html):

1. Turn Amazon's updates back on with the scriptlet linked in that guide (or in Jobman).
2. Put the official firmware file, the **same version or newer** than the one installed, in the
   Kindle's top folder and choose **Update your Kindle**, or restart it.
3. Factory reset the Kindle, then sign in again. Purchased books download again; copy anything
   you had added yourself back from the backup's `documents` folder.

This is a well-trodden path, not a guarantee: any firmware change carries a small risk. Also note
that a later firmware may be one that cannot be jailbroken again.

## 3. Jailbreak

Which method works depends on model and firmware. From KindleModding's data, December 2026:

| Method | Voyage, Oasis 1, Oasis 2 | Oasis 3 (2019) | Paperwhite 10th gen (PW4) | Paperwhite 11th gen (PW5) | Needs |
|---|---|---|---|---|---|
| WinterBreak2 | 5.6.1.1 to 5.16.3, and 5.16.5 | same | same | same | Computer, Wi-Fi |
| SpiderCat | no | 5.16.3 to 5.19.5 | 5.16.3 to 5.19.5 | 5.16.3 to 5.19.5 | Wi-Fi |
| WinterBreak | up to 5.18.0.2 | up to 5.18.0.2 | up to 5.18.0.2 | up to 5.18.0.2 | A registered Kindle |
| Sanctuary | no | 5.16.4 to 5.18.3 (not 5.16.5) | same | same | Wi-Fi |
| Nosebleed | no | 5.16.4 to 5.18.6 | no | 5.16.4 to 5.18.6 | Wi-Fi |
| Véra | no | no | no | 5.17.1 to 5.20.3 | Wi-Fi |

In short: **SpiderCat** for an Oasis 3 or Paperwhite on 5.16.3 or newer, **WinterBreak2** for a
Voyage, an older Oasis, or older firmware. Amazon's last firmware for the Voyage was 5.13.6 and
for Oasis 1 and 2 was 5.16.2.1.1, so WinterBreak2 covers them. Confirm with the wizard above; each
method has a guide at `https://kindlemodding.org/jailbreaking/<Name>/`.

The modern jailbreaks finish by installing a package manager (KPM) and blocking Amazon's
updates for you. Afterwards, with Wi-Fi on, type these into the Kindle's search bar:

```
;kpm update
;kpm install jobman      (update blocking, plus SSH; needs firmware 5.16.3 or newer)
;kpm install koreader    (not needed for the frame, but its SSH server is handy)
```

Typing `;log` in the search bar confirms the jailbreak is active.

Older guides talk about KUAL, MRPI and "Universal Hotfix". On current firmware those are
legacy. Apps are now **scriptlets**: shell scripts in the Kindle's `documents` folder that show
up in the library like books and run when tapped. That is how Dawn Patrol starts.

## 4. Get the server running first

The Kindle needs something to download. Either deploy the server
([`HOSTING.md`](HOSTING.md)) or, for a first test on your home Wi-Fi, run `npm start` on a
computer and use its address (`http://192.168.x.x:8787`).

Open the admin page, pick your Kindle model under **Kindle**, and save.

Quick look with no jailbreak at all: open `https://YOUR-SERVER/frame` in the Kindle's built-in
browser. It shows the frame and reloads it every 15 minutes. The browser cannot keep the
screen awake reliably, so this is for a first look, not for the nightstand.

## 5. Copy the client to the Kindle
> **Older Kindles and HTTPS.** The client ships a current certificate bundle (`cacert.pem`) next
> to it, because a Kindle from 2018 or earlier may not trust newer certificate authorities such as
> Let's Encrypt (which Vercel uses). It is copied automatically with the `dawnpatrol` folder.


Plug the Kindle into a computer (on a Mac, see "Using a Mac" above). From this repository's
`kindle` folder copy:

- the folder `dawnpatrol` to the top level of the Kindle drive
- the three files in `documents` into the Kindle's `documents` folder

Before copying, edit `dawnpatrol/config.sh` on the computer and set `SERVER_URL` to your
server's address (no trailing slash). Then eject and unplug.

Three new "books" appear in the library.

## 6. Probe, then test, then start

Do these in order.

**Dawn Patrol Probe.** Tap it. It changes nothing; it writes `dawnpatrol/probe.txt` describing
this Kindle: firmware, screen size, which wake-up clock it has, whether `curl` can reach an
HTTPS site. Plug in and read it. The lines that matter:

- `xres` / `yres`: should match the device you picked on the admin page.
- `rtc devices`: the client uses `rtc1` if present, otherwise `rtc0`. Both are handled.
- `https status 200`: the Kindle can make HTTPS requests.

**Dawn Patrol Test.** Tap it with Wi-Fi on. It downloads one frame and draws it over whatever
is on screen. Nothing else changes and the normal Kindle keeps working. If the picture is
there, the hard part is over. If not, read `dawnpatrol/logs/test.log`.

**Dawn Patrol Start.** Unplug from the computer first. Tap it. The Kindle's normal interface
stops, the frame appears, and from then on it refreshes on the schedule set on the admin page.
On battery it sleeps between refreshes; on a charger it stays awake.

Leave it on a **wall charger** on the nightstand if you can. It will run for weeks on battery
(the PW3 port this is based on measured about 3% a day at 15-minute refreshes), but a frame
that is always plugged in never has a flat day.

## 7. Stopping and getting the Kindle back

- Create an empty file named `STOP` in the `dawnpatrol` folder, or run
  `sh /mnt/us/dawnpatrol/stop.sh` over SSH. The normal interface returns at the next wake-up.
- Or hold the power button for about 40 seconds.

Plugging into a **computer** puts the Kindle in USB drive mode, which unmounts the folder the
client runs from and stops it. That is the easy way to stop it, and the reason to use a wall
charger for normal running.

## Things to check if it misbehaves

| Symptom | Likely cause | What to do |
|---|---|---|
| Test draws nothing | No Wi-Fi, wrong `SERVER_URL`, or HTTPS trouble | `logs/test.log` has the `curl` error. Try the server's plain `http://` LAN address to separate TLS from everything else. |
| Picture is offset, tiny or has a margin | Screen size mismatch | Compare `probe.txt` with the device on the admin page, or set `SCREEN_W` / `SCREEN_H` in `config.sh`. |
| Status bar or clock draws over the frame | The interface did not fully stop | `logs/dawnpatrol.log` says which job was stopped. Report the "init system / UI jobs" section of `probe.txt`. |
| Never wakes up after the first frame | Wake alarm not honoured | Set `SUSPEND=never` in `config.sh` and keep it on a charger. |
| Frame looks faint or ghosted | E-ink ghosting | Lower `FULL_REFRESH_EVERY` to 1 or 2. |
| Dark frame at night is too bright or too dim | Frontlight | Set **Frontlight** on the admin page (0 is off). |

## Other clients that work with this server

The server also speaks two protocols used by existing, maintained Kindle clients. Use these if
you would rather not run the scripts in this repository.

**kindle-dash-pw3** (<https://github.com/pusi77/kindle-dash-pw3>), the tested Paperwhite 3 port
that the Dawn Patrol client borrows from. In its `local/env.sh`:

```sh
DASH_URL="https://YOUR-SERVER/kindle.png?kindle=1&w=1236&h=1648"
INTERVAL_MINUTES=30
ACTIVE_HOURS="5-20"
TIMEZONE="America/Los_Angeles"
ALLOW_SERVER_SCHEDULE=true    # lets the admin page set the schedule
```

It sends the battery level, and with `ALLOW_SERVER_SCHEDULE=true` it follows the schedule from
the admin page. It is tested on the Paperwhite 3 only: on a PW4 or PW5 the `RTC` and
`BACKLIGHT` paths at the top of its `dash.sh` may need changing (the probe report tells you
what exists), and it ships a small ARM helper binary that is unverified on the PW5.

**TRMNL clients** (<https://github.com/usetrmnl/trmnl-koreader>, a KOReader plugin, and
<https://github.com/usetrmnl/trmnl-kindle>). Set the client's server address ("Base URL") to
your server. The frame is served at the Kindle's own resolution and the refresh rate follows
the admin page.

## What a Kindle cannot do

- **Make noise.** Paperwhites have no speaker. Bluetooth audio from a jailbreak exists but is
  not something to rely on for an alarm, so the audible alarm is the phone notification.
- **Show colour or animation.** 16 grays, and each refresh takes about a second.
