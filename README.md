# Hotswap

A local coding workbench with swappable tuning packs, for models run by llama.cpp.

## Start

1. Install [llama.cpp](https://github.com/ggml-org/llama.cpp) (`winget install llama.cpp`, or `brew install llama.cpp`) and Python 3.9 or later.
2. Start the model. Windows: drag the `.gguf` onto `start-model.bat`. Mac or Linux: `./start-model.sh model.gguf`.
3. Run `python app.py` and open http://127.0.0.1:7777

Run `pip install cryptography pypdf` once. The first turns on the core's journal, the second lets libraries read PDFs.

If the model is in `.safetensors` files, convert and shrink it first. From a llama.cpp source checkout:

    pip install -r requirements.txt
    python convert_hf_to_gguf.py /path/to/model --outtype bf16 --outfile model-bf16.gguf
    llama-quantize model-bf16.gguf model-Q4_K_M.gguf Q4_K_M

The first file is about as large as the original, so check disk space.

## Threads and the core

Every thread has its own folder, `threads/<name>/`:

- `brief.md`: what this thread is about, included in every message
- `files/`: data for this thread only. Small sets are given to the model in full, larger ones are searched
- `project/`: whatever Build and test makes here
- `thread.json`: the conversation

`core/` is shared by every thread: its memory is included in every message, and `library/` is searched when relevant. This thread's data ranks above pack and core data, and its brief wins over shared memory where they differ. Threads can't see each other's files, so put anything they should share in the core.

You write the brief and memory yourself; the model doesn't change them. Removed threads and files move to a `_removed` folder, so you can get them back. Threads and the core are ignored by Git.

### Amend-only memory

Core memory lives in `core/memory.jsonl` and can only grow. Each entry is numbered and dated. To correct one, amend it: that adds a new entry pointing at the old one, and the old one stays in the history. The model gets the current entries in every message and can still look up earlier versions. If current entries pass about 12,000 characters, the newest are always included and older ones are searched.

Each entry carries a fingerprint of the one before it, so Hotswap warns you if the file was changed outside the app. It can't stop someone with access to the file from changing it, and it can't detect entries cut from the very end, so keep a backup. Don't put passwords or other secrets in it, because the app has no way to remove them.

### The core's journal

In Chat, the model can write its own journal entries. The app takes them out of the reply, encrypts them (AES-256-GCM) into `core/journal.enc`, and gives them back to the model in later messages, in every thread. You see how many entries there are, not what they say. Like memory, the journal only grows.

What "it holds the key" means here: the app makes a random key in `core/journal.key` and uses it only for the model. A model can't keep a secret by itself, because it has nowhere to store one, so the key has to be on this computer. That means:

- Anyone who controls this computer, including you, can open the journal. `python app.py --open-journal` does it, and adds a note to the journal saying it was opened.
- Encryption protects the journal if `journal.enc` is copied without the key. It doesn't protect it from other programs running under your account, including code run by Build and test.
- The model might mention its journal in a reply.
- If the key is lost, the journal can't be recovered. Back up the key, ideally apart from the journal.

## Packs

Each folder in `packs/` is one pack, re-read on every message:

- `prompt.md`: the tuning prompt
- `library/`: PDFs, text and code it can look things up in
- `pack.json`: name, description and `check`, the command that proves a build works. Optional: `sampling` overrides, and `lora`, such as `[{"id": 0, "scale": 1.0}]`, for an adapter loaded with llama-server's `--lora`

Keep prompts short. Put facts in the library and behaviour in the prompt. Swapping packs mid-chat makes the model re-read the conversation, so the first reply after a swap is slower.

## Build and test

The model writes files into the thread's `project` folder, the pack's check runs, and failures go back to the model for another attempt. Tests that existed before the build are locked so it can't edit them to pass.

**This runs code the model wrote, with your user account's permissions. It is not a sandbox.** Use a virtual machine or a separate account for anything you don't trust.

## Settings

`config.json` holds how much of a thread's files to include in full (`thread_files_in_full`, in characters), the context size, sampling and number of attempts. If you change `context_tokens`, change `-c` in the start-model script to match. Sampling values are a starting point: check your model's page for its recommended ones.

## Earlier projects

This repository used to hold Goom and Nipping Tool. Both are kept in full on the `archive/goom` and `archive/nipping-tool` branches.
