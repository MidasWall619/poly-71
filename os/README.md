# AgentOS

A small, air-gapped operating system for Hotswap and its agents, built on Ubuntu 26.04 LTS. It starts straight into Hotswap, and is offline unless you turn the network on.

## Getting it onto a drive

The easiest way is the [wizard](../wizard/README.md), which downloads the newest AgentOS, writes it and checks it. Or by hand:

1. Download `agentos.img.xz` from the newest AgentOS release on the repository's **Releases** page.
2. Write it to the M.2 drive (in a USB enclosure) or a USB stick with **balenaEtcher** or **Rufus**, which both read `.xz` files directly. **Everything on that drive is replaced.** Choose the drive carefully.
3. Plug it into the computer, turn it on, and choose the drive from the start-up menu, often F12, F11 or F8.

## Which computers it starts on

**Any 64-bit x86 PC** (Intel or AMD), from USB or an internal drive:

- **Newer PCs (UEFI)**, with Secure Boot on or off.
- **Older PCs (legacy BIOS)**, including ones with no UEFI at all.

This goes for the bootable backup copy too, so after a fire any PC you can find will do. It just runs slower:

| What the PC has | What happens |
|---|---|
| NVIDIA card | Full speed |
| AMD or Intel graphics | The model runs on that, slower |
| No usable graphics card | The model runs on the processor. Works on any 64-bit chip, even an old one, but much slower |
| Less memory than the model needs | Still runs, reading from the drive as it goes. Very slow, but your agents are all there |

If the screen stays black, restart and choose **AgentOS, basic graphics**.

To build it yourself on Ubuntu 24.04 or later: `sudo os/build.sh agentos.img`

## First start

Setup asks for:

- **Your keyboard layout.** Your passphrase is typed with it.
- **Your time zone.**
- **A passphrase** of at least 12 characters. It unlocks the agents' space at every start, and it's also the password of the `owner` account.

Then it uses the rest of the drive for your agents, encrypted, and shows a **recovery key**. Write it on paper and keep it away from the computer. If power is lost during setup, it continues where it left off.

The drive's own system part is not encrypted, but it holds only the software everyone downloads. Your agents, models, passphrase and settings are all inside the encrypted part.

## Every day

- The main screen is Hotswap.
- **Ctrl+Alt+F2** opens a login. Log in as `owner` and type `agentos` for the menu: add a model from a USB drive, connect a library drive, turn the network on for a while, see how things are, restart or turn off.
- **Ctrl+Alt+F1** goes back to Hotswap.

**Adding a model:** put the `.gguf` file (all its parts, if it's split) on a USB drive, choose **Add a model** and pick it. It's copied, read back to check, then started.

## Network

**Off** is how every start begins:

- Every network link is switched off.
- The firewall drops everything in and out.
- Wi-Fi, Bluetooth, mobile data and NFC can't switch on at all, because their drivers are blocked from loading.
- FireWire is blocked too, because it can read memory directly.

**On** is for setup only. From the menu, choose one, four or eight hours, and then:

- It turns itself off again when the time is up, and at every restart.
- Cable only, and nothing from outside can connect in.
- **Your agents, their code, the model and the screen still can't reach the network.** The firewall refuses them by account, and counts every attempt.
- Even the owner can reach only web, name lookup and time services.

**Also:**

- The system refuses unsigned kernel code, can't be switched into a different kernel while running, and hides kernel details from programs.
- Code your agents write runs with no network, sees only its own build folder, and is stopped before it can use more than 8 GB of memory or 2,000 processes.

**What it doesn't protect against:** someone with the computer and your passphrase or recovery key, or a determined attacker with long physical access to the running machine. Keep the computer somewhere only trusted people can reach.

## Backups

Every 15 minutes AgentOS takes an instant snapshot of your agents' space, then sends what changed to each backup drive that's plugged in. Each backup drive is encrypted, opens with your passphrase, and is unlocked only while it's being written.

Set them up in the menu: **Backups → Add a backup drive**. Unplug every drive you don't mean to erase first. There are two kinds:

- **Bootable copy**, for the external M.2. It holds the whole system as well as your agents. If this computer is lost, plug it into another one and start from it: after your passphrase, it restores your agents from its newest backup and tells you, and them, how old that is.
- **History**, for the external and internal hard drives. It keeps every backup for a day, then one an hour for a week, one a day for 90 days, and one a month after that.

**Memories, journals and training examples only ever grow.** Before every backup AgentOS checks that. If one shrank or changed, it warns you, and stops thinning out old backups until you've looked: **Backups → Clear a memory warning**.

**Backups → Go back to an earlier backup** lists every backup on this drive and on connected backup drives. Choose one and the computer restarts as it was then. What you had is set aside, not deleted, so this can be undone.

The first backup to a drive copies everything, models included, so it takes a while. After that, only changes are sent.

Keep one backup drive in another building, and swap it every week or two. A drive that's always plugged in can burn with the computer.

## Updates

Updates keep everything: agents, memories, models, settings, passphrase and backup drives.

1. Put the new `agentos.img.xz` (and its `.sha256` file, if you have it) on a USB stick.
2. In the menu choose **Update AgentOS → Update from a USB drive**, then pick the stick and the file.

It checks the file, makes sure it really is AgentOS, backs up your agents, and keeps the current system before replacing it. Then it restarts. It takes about 15 minutes.

If anything goes wrong, even halfway through, choose **Update AgentOS → Undo the last update** and restart. You're back exactly where you were.

## Power

Plug the UPS's USB cable into this computer. AgentOS reads it every minute (most UPSes work, through Network UPS Tools).

- **Power out:** a backup starts at once, and your agents are told with every message how much battery is left.
- **Battery low** (30%, or 5 minutes left): AgentOS shuts down cleanly.
- **Power back:** everything carries on.

**Plan downtime** in the menu tells your agents ahead of time. A backup runs 10 minutes before, and if you choose, the computer turns itself off at that time.

## Things that don't work yet

- **Wi-Fi.** Deliberately left out.
- Tested in a virtual computer only: setup, backups to two drives, catching a damaged memory, going back to an earlier backup, starting a new computer from the bootable copy (on both UEFI and old-style BIOS), and updating and undoing an update. **Not yet tested with a real UPS,** real hard drives or a real NVIDIA card.
- **Drives set up before backups existed** can't take snapshots. Set the drive up again, or let a bootable copy restore onto a new one.
