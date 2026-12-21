@echo off
rem Drag your .gguf file onto this script (for split files, use the first one).
rem --cpu-moe keeps the big "expert" layers in RAM and the rest on the GPU.
llama-server -m "%~1" --host 127.0.0.1 --port 8080 --jinja -ngl 99 --cpu-moe -c 65536 -np 1
pause
