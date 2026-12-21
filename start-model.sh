#!/bin/sh
# Usage: ./start-model.sh /path/to/model.gguf   (for split files, give the first one)
# --cpu-moe keeps the big "expert" layers in RAM and the rest on the GPU.
exec llama-server -m "$1" --host 127.0.0.1 --port 8080 --jinja -ngl 99 --cpu-moe -c 65536 -np 1
