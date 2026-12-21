# The exam

Fixed tasks that show whether a change helps: a new tuning prompt, a new pack, or an add-on. The exam runs each task with Build and test, using a hidden agent with no memory, and records whether its tests passed and in how many attempts.

Each task is a folder:

- `task.md`: the request, exactly as it is sent
- `exam.json`: which pack it uses, such as `{"pack": "firmware"}`
- `start/`: the starting files, tests included. Tests are locked, so the model can't change them to pass.

These four are starters. Replace them over time with real tasks from your own projects: something an agent once got wrong is the most useful kind. Keep each task's tests fixed once added, or older results stop being comparable.
