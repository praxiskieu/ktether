# User Journeys

## Scope

These journeys describe the local MVP in `PRODUCT_VISION.md` and `MVP_SCOPE.md`. The first audience is an engineering team. The quiz creator, engineering reviewer, and learner use the same local machine at different times. There are no user accounts or shared web deployment in the MVP.

In this document, **publish** means making approved questions available in the local quiz. It does not mean deploying a website.

## Journey 1: Create and publish a quiz

**Actor:** Quiz creator, followed by an engineering reviewer.

**Goal:** Make a checked quiz about a specific engineering topic available on the local machine.

| Step | Actor action | Product response | Done when |
| --- | --- | --- | --- |
| 1. Define the quiz | Creator selects a product or system, engineering audience, learning goal, and question count. | The local run records these inputs. | The topic and goal can be reviewed with the draft. |
| 2. Choose evidence | Creator selects a local Git repository and/or local Markdown files. | The local collector records selected paths and available commit or file version information. | The creator can see which files were included. |
| 3. Create a draft | Creator runs an AI agent locally using the project's instructions and output format. | The agent produces a local draft file with questions, choices, correct answers, explanations, and source references. | The draft matches the documented format. |
| 4. Check the draft | Engineering reviewer opens the draft and checks each question against its cited source. | Questions with missing or conflicting evidence remain unresolved. | The reviewer can approve or reject each question. |
| 5. Record approval | Reviewer marks each accepted or rejected question in the local file and records their name. | Review status is stored with each question. | Every question intended for learners has `approved` status and a reviewer name. The local file records approval but does not verify identity. |
| 6. Validate | Creator runs the local validation command. | The command reports missing fields, invalid answers, broken source references, and unapproved questions. | An invalid question cannot enter the learner quiz. |
| 7. Publish locally | Creator makes the validated approved set available in the local quiz interface. | The interface loads approved questions only. | A learner on the same machine can open the quiz. |

**If the agent cannot support an answer:** It marks the question for review; the reviewer fixes or rejects it. It cannot be approved without a usable source reference.

**If a source changes later:** The creator runs the local change check. It lists affected approved question IDs for engineering review before the team relies on them again.

## Journey 2: Learn and take a quiz

**Actor:** New engineer using the same local machine.

**Goal:** Check understanding of an engineering process or system and see the evidence for each answer.

| Step | Learner action | Product response | Done when |
| --- | --- | --- | --- |
| 1. Read the process | Learner opens the original local Markdown files or Git repository documents outside the quiz interface. | The source documents remain in their original local location; the quiz interface does not copy them into a learning page. | The learner has read the material needed for the quiz. |
| 2. Find a quiz | Learner opens the local quiz interface and selects an available engineering quiz about that topic. | The interface shows quizzes made from approved questions. | The learner chooses a quiz that matches the material they read. |
| 3. Answer | Learner selects one choice for a single-answer question or more than one choice for a multiple-answer question. | The interface records the selections for this attempt on the local machine. | The learner can submit both supported question types. |
| 4. See result | Learner submits the quiz. | The interface shows the result. For a multiple-answer question, the selected set must match the correct set. | The learner can tell which questions were answered correctly. |
| 5. Review | Learner opens the answers and explanations after submission and follows the source references when needed. | The interface shows the correct answer, explanation, and source for each question. | The learner can see why an answer is correct and where it came from. |

**If a quiz has no approved questions:** It is not available for the learner to take. The creator must first finish engineering review.

## Later journeys

Shared publishing, sign-in, progress across devices, learner-facing AI chat, authoring in a GUI, and tracks for sales or other roles are later work. They are not part of these MVP journeys.
