# Ktether synthetic demonstration

[Watch the recording](synthetic-demo.webm). It captures the earlier learner interface and CLI with the built-in synthetic retry fixture. The recording has no audio. The terminal scenes present excerpts from actual CLI output. The current Practice and Exam flows are available through `npm run demo` and the [UI reference](../ui-reference/README.md).

The screenshots below show the current learner UI. The [UI reference gallery](../ui-reference/index.html) uses them as the baseline for the proposed **Practice all topics** and **Custom practice** flows.

| Step | What the demo shows |
| --- | --- |
| Choose a quiz | [Catalogue screenshot](catalogue.png). **Practice quizzes** lists three synthetic topics. The recording opens **Retry procedure**. |
| Answer and submit | [Question screenshot](question.png). The learner answers a single-answer question and a multiple-answer question, then confirms submission. |
| Read the result and source | [Results and evidence screenshot](results-evidence.png). The result shows two correct answers. The expanded runbook reference includes its heading, recorded version, and freshness notice. |
| Preview review | The CLI displays the candidate for `q-2` and its cited runbook line. The preview leaves the draft unchanged. |
| Edit evidence and check impact | The creator edits the copied `retry-runbook.md` under **Before retrying**. The CLI reports `source_content_changed` for `q-1` and `q-2`. The earlier package remains available at its recorded version. |

To follow the same sequence locally, run `npm ci` and `npm run demo` from the repository root. Open the printed loopback URL and leave the demo running while you use a second terminal. Set `demo_dir` to the printed synthetic workspace path and add the checkout's `bin` directory to `PATH` in that terminal before previewing `q-2`. [CLI setup](../../README.md#set-up-the-cli)

```bash
ktether review --input "$demo_dir/drafts/retry.draft.json" \
  --question q-2 --decision approved --reviewer "Synthetic preview" \
  --config "$demo_dir/quiz.config.json"
```

Edit the copy at `$demo_dir/sources/markdown/retry-runbook.md`. In the **Before retrying** section, add “and retry time” after “the failure.” Run the check against the existing published package.

```bash
ktether check-sources --input "$demo_dir/published/retry-quiz.json" \
  --config "$demo_dir/quiz.config.json"
```

The command returns exit code 1 and identifies both affected questions. Stop the demo with Ctrl+C to remove the temporary workspace.
