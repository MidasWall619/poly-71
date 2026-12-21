# AgentOS

A small, air-gapped operating system for Hotswap and its agents, built on Ubuntu 26.04 LTS. It starts straight into Hotswap, and is offline unless you turn the network on.

## Getting it onto a drive

The easiest way is the [wizard](../wizard/README.md), which downloads the newest AgentOS, writes it and checks it. Or by hand:

1. Download `agentos.img.xz` from the newest AgentOS release on the repository's **Releases** page.
2. Write it to the M.2 drive (in a USB enclosure) or a USB stick with **balenaEtcher** or **Rufus**, which both read `.xz` files directly. **Everything on that drive is replaced.** Choose the drive carefully.
3. Plug it into the computer, turn it on, and choose the drive from the start-up menu, often F12, F11 or F8.

It starts on most PCs from 2015 onwards, from USB or an internal drive, with Secure Boot on or off. If the screen stays black, restart and choose **AgentOS, basic graphics**.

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

## Things that don't work yet

- **Updates.** Writing a new image to the drive erases your agents. Until there's an update path, set up once and keep that drive. Backups are next on the list.
- **Backups and power (UPS) monitoring.** Planned, not built.
- **Wi-Fi.** Deliberately left out.
- Tested in a virtual computer only, with Secure Boot on. It hasn't run on real hardware or with a real NVIDIA card yet.
