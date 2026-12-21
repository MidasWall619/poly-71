# Hotswap

A local coding workbench with swappable tuning packs, for models run by llama.cpp.

Hotswap also comes as its own air-gapped operating system, **AgentOS**: see [os/README.md](os/README.md).
To shrink a model to 4-bit, or write AgentOS to a drive, use the [wizard](wizard/README.md).

## Start

1. Install [llama.cpp](https://github.com/ggml-org/llama.cpp) (`winget install llama.cpp`, or `brew install llama.cpp`) and Python 3.9 or later.
2. Start the model. Windows: drag the `.gguf` onto `start-model.bat`. Mac or Linux: `./start-model.sh model.gguf`.
3. Run `python app.py`. It opens your browser with a private link that changes on every start.

Run `pip install cryptography pypdf pillow` once, before step 3. The first is required, the second lets it read PDFs, and the third lets it keep images.

If the model is in `.safetensors` files, convert and shrink it first. From a llama.cpp source checkout:

    pip install -r requirements.txt
    python convert_hf_to_gguf.py /path/to/model --outtype bf16 --outfile model-bf16.gguf
    llama-quantize model-bf16.gguf model-Q4_K_M.gguf Q4_K_M

The first file is about as large as the original, so check disk space.

## Agents, projects and the core

    core/                    shared by every agent, and holder of the one key
      core.key
      memory.log             shared memory
      journal.log            the core's own journal
      library/               shared files (not encrypted, so you can drop files in)
    agents/<name>/
      key.enc                this agent's key, sealed by the core
      memory.log             its memory, carried across its projects
      journal.log            its journal
      projects/<project>/
        project.enc          chat and brief
        files/               this project's data
        build/               code it wrote (not encrypted, so you can open and run it)

An agent keeps its memory and journal from one project to the next. Files, briefs and chats stay in their own project. The core is an agent too, with its own projects and journal.

**Who can write what**

| | Shared memory | An agent's memory | Its journal |
|---|---|---|---|
| You | add, amend | add, amend | no |
| That agent | no | add, amend its own entries | add |
| Another agent | no | no | no |
| The core agent | no | no | no |

Memories and journals only grow. An amendment is a new entry pointing at an old one, and the old one stays. No part of the app can edit or delete an entry. Removing a file, project or agent moves it to a `_removed` folder.

**Founding memories** are always in view, however old they get. An agent's purpose is its first. Only you can add or amend them, and together they're limited to about 6,000 characters. Other memories are in view newest first, up to about 12,000 characters, and older ones are searched.

**Images.** Add PNG, JPEG, WebP, GIF, BMP or TIFF files to a project, and its agent can keep them with a journal entry. It can also keep images its own code made in the `build` folder. The journal's copy is separate from the project's: at most 1600 pixels a side, compressed, with location and other hidden data removed, and sealed with the agent's key. It stays even if the project is removed.

A coding model reads only text, so it can't see the picture. It works from what you tell it, or from a description. To have images described when you add them, list a guest that can see images and name it in `config.json`: `"eyes": "Teacher"`. That guest is then sent every image you add to any project, so choose one running on your own computer if they're private.

**What the protection covers**

- Each agent has its own random key, and everything sealed is bound to its owner. Copying one agent's memory into another's folder doesn't work: it won't open.
- Each entry is bound to the one before it, so Hotswap warns you about outside changes. It can't detect entries cut from the very end.
- The app opens only the selected agent's data when that agent is working.
- Names of agents, projects and files, and the dates of entries, are not encrypted.
- `core/core.key` unlocks everything, and it has to be on this computer. You, or a program running under your account, could use it, change files or delete them. Encryption is not a substitute for a backup.
- **Back up `core/core.key` somewhere separate.** Without it, nothing can be recovered.

**Getting your data out**

    python app.py --export AGENT FOLDER      readable copy of projects and memory
    python app.py --open-journal AGENT [FOLDER]   shows a journal, and notes in it that you did.
                                                  With a new folder name, also saves its images there

AGENT is the folder name, or `core`.

## Packs

Each folder in `packs/` is one pack, re-read on every message:

- `prompt.md`: the tuning prompt. Earlier versions are kept in the pack's `_removed` folder
- `library/`: PDFs, text and code it can look things up in
- `pack.json`: name, description and `check`, the command that proves a build works. Optional: `sampling` overrides, and `lora`, such as `[{"id": 0, "scale": 1.0}]`, for an adapter loaded with llama-server's `--lora`

Keep prompts short. Put facts in the library and behaviour in the prompt. Swapping packs mid-chat makes the model re-read the conversation, so the first reply after a swap is slower.

## One model for life

Agents keep the same model. They grow through memory, lessons and skills, and learn from newer models without becoming them.

**Lock this model for life** saves a fingerprint of the running model file in `core/model.json`. From then on the agents work only when that exact file is running, and anything else gets a clear refusal. Choose carefully first: a different quantization (say Q4 and Q5) counts as a different model. Hotswap has no unlock. Keep copies of the model file, and of the llama.cpp version that runs it, in your backups.

**Growing without becoming someone else.** The locked model file is never altered. Training may add a small separate add-on (a LoRA) that sits on top of it, made from the agents' own work and your corrections. Rules for add-ons:

- Every version is kept, and none replaces the file underneath. Taking an add-on away gives back the original.
- Memories marked as learned with a guest stay out of the training data unless that model's terms allow it.
- An add-on is used only if it does better on your own test tasks than going without it.

The lock checks the model file. It doesn't yet check or record which add-ons are loaded, and Hotswap doesn't train them yet.

**Guests** are other models your agents can study with. Add them to `config.json`:

    "guests": [{"name": "Teacher", "server": "http://127.0.0.1:8081", "model": "local"}]

Any OpenAI-compatible server works. For one that needs a key, add `"key_env": "NAME"` and put the key in that environment variable, not in the file. Then choose **Study with Teacher**:

1. The guest is sent only the message you typed. It never gets the agent's memory, journal, files or chat. If it runs online, that message leaves your computer.
2. Your agent reads the answer as one outside opinion, then gives its own.
3. Anything it decides to remember is marked as learned with that guest.

That mark matters if you ever train on your agents' work: many models' terms restrict using their answers to train another model, so check before including those entries.

## The library

Open **Library** from the main page. It uses two drives or folders, and never formats either:

- **Large library:** holds everything, sorted into `Kind/Topic/file`. Put new files in its `_inbox`, then press **Sort the inbox**. A folder inside the inbox becomes the topic.
- **Portable library:** the same folders. It holds everything until it's 95% full, then keeps the most important items.

**What stays when the portable drive is full:** first anything marked **Always keep**, then the highest importance, then what the agents use most, then smaller files. Items that don't fit still appear in `catalogue.csv` and `catalogue.db` on the drive, marked as not carried. Disc images made of several files (with a `.cue`, `.gdi` or `.m3u`) stay together.

**Ask the model to catalogue** suggests a topic, a summary and an importance for new items. It judges PDFs, text, code and data by their opening text, and everything else by name only. Anything you set yourself wins.

**Safety**

- Every copy is read back and compared before it counts.
- A file leaves the portable drive only after the large library's copy has been checked and found good. If that copy is missing or damaged, the portable one is kept.
- Files are never erased from the large library. Exact duplicates move to `_duplicates`, damaged files to `_damaged`.
- **Check and repair** reads every file on both drives and mends a bad copy from a good one. On large drives this takes many hours.

Every agent can search the text of the library. Shared core and pack files you add are copied to the inbox. **A project's own files are not,** because they're private to one agent. The library is not encrypted, so encrypt the portable drive itself if it could be lost.

`portable_limit_gb` in `config.json` caps how much of the portable drive is used. 0 means no cap.

## Build and test

The model writes files into the project's `build` folder, the pack's check runs, and failures go back to the model for another attempt. Tests that existed before the build are locked so it can't edit them to pass.

Checks run isolated, so code one agent wrote can't reach another agent, the core or the network. Hotswap uses the first of these it finds:

- **Linux:** bubblewrap (`apt install bubblewrap`)
- **Mac:** the built-in sandbox
- **Windows, or anything else:** Docker, which must be running. The check runs inside `docker_image` from `config.json`, or a pack's own `docker_image`, so that image needs the tools the check uses. The default has Python and common C/C++ tools but not CMake or Node.

If it finds none, Build and test stays off. `allow_unisolated_builds` in `config.json` turns it on anyway, which means that code could read or damage any agent's data. `build_network` lets checks use the network, for example to download packages.

On Linux, isolated code sees only system programs and its own build folder: no home folders, no other drives, no backups. On a Mac it can't read Hotswap's data or external drives, but it can still read other files your account can. There is no limit yet on the memory or total disk space a check can use.

## Growth

Open **Growth** from the main page. It has three parts:

- **This computer, for training:** the processor, memory, graphics card and model, and which training path this machine would take. The fast path (KTransformers) needs a processor with AVX-512. The slow path works on any processor.
- **Training examples:** under every reply in a chat, **Good example** keeps it as it was, and **Correct it** lets you rewrite it into what it should have said. Every build that passes is kept too. Examples are stored encrypted with the agent's key. **Export** writes them as a plain file in the "messages" format most trainers read, with the original kept as `rejected` for corrections. Anything from study with a guest is left out.
- **The exam:** fixed tasks, sat by a hidden agent with no memory, so results show the model and its add-ons alone. See [exam/README.md](exam/README.md) to add your own.

The **Add-ons workshop**, linked from Growth, is where you plan an add-on: describe what it should teach, choose which agents' work and which kinds of example it learns from, pick a strength, write or import your own examples, and press **Prepare training set**. Each version is kept with its examples and settings in `addons/NAME/vN/`, unencrypted, in the format LLaMA-Factory reads. Your own examples are stored encrypted.

Training itself isn't built yet. It comes once the model runs on your desktop and can be tested there.

## Reading the data without Hotswap

[FORMAT.md](FORMAT.md) explains every file in plain language, so the data can outlive the app.

## Tests

    python -m unittest discover -s tests -v

They run against a temporary copy with a stand-in model, so they never touch your agents.

## Settings

`config.json` holds how much of a project's files to include in full (`project_files_in_full`, in characters), the context size, sampling and number of attempts. If you change `context_tokens`, change `-c` in the start-model script to match. Sampling values are a starting point: check your model's page for its recommended ones.

## Earlier projects

This repository used to hold Goom and Nipping Tool. Both are kept in full on the `archive/goom` and `archive/nipping-tool` branches.
