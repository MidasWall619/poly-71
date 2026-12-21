# AgentOS wizard

Shrinks a model to 4-bit, and writes AgentOS to an M.2 or USB drive. It runs on the computer you set things up on, which needs the internet.

## Start it

You need Python 3.9 or later. Windows: get it from [python.org](https://www.python.org/downloads/) and tick **Add python.exe to PATH**. Macs and Linux usually have it already.

Download this repository (green **Code** button, then **Download ZIP**) and unzip it. In the `wizard` folder:

- **Windows:** double-click `Start wizard (Windows).bat` and choose **Yes** when Windows asks for permission.
- **Mac:** right-click `start-wizard-mac.command`, choose **Open**, then type your Mac password.
- **Linux:** run `./start-wizard-linux.sh`

A page opens in your browser. Keep the black window open while you use it.

## Shrink a model

1. **Browse** to the model: its folder, or its `.gguf` file. For a model split into parts, pick any part.
2. Choose where the result goes. That drive needs free space of roughly **1.4 times the model's size**, because there's a full-size in-between step.
3. Press **Shrink**.

The first time, it downloads llama.cpp's tools, about 1 GB, into `wizard/tools`. A 160 GB model takes a few hours, mostly reading and writing. The result is one file ending in `-Q4_K_M.gguf`, about a third of the size. Your original is never changed, and the in-between file is removed afterwards unless you tick the box.

## Write AgentOS to a drive

1. Put the M.2 in a USB enclosure and plug it in, or fit it in the computer.
2. Press **Download the newest**, or **Browse** to an `agentos.img.xz` you already have.
3. Choose the drive. The computer's own drive is greyed out and can't be chosen.
4. Type the drive's size, as shown, to confirm, then press **Erase and write**.

It writes, reads everything back to check it, then tells you it's done. On a Mac it also ejects the drive. Writing 9 GB takes about 2 to 10 minutes, depending on the drive.

**Everything on the chosen drive is replaced.** Unplug every drive you don't need first, especially library and backup drives.

## Tested

The shrinking and the drive writing were tested on Linux, with a test drive. **Neither has been tested on Windows or a Mac yet.** If anything goes wrong, balenaEtcher writes the same image just as well.
