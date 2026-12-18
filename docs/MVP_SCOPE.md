# MVP Scope

## Purpose

This document defines the smallest useful version of the product in `PRODUCT_VISION.md`. The MVP helps an engineering team turn selected internal sources into reviewed quiz questions and take those quizzes on one person's local machine.

## MVP users and environment

- A quiz creator selects the engineering topic, learning goal, and sources, and uses an AI agent on their machine to create a draft.
- An engineering reviewer checks questions and source evidence and approves or rejects them.
- A learner takes an approved quiz on the same machine and reviews the answers.
- The product runs locally. It does not require an internal web deployment or user accounts.

## In scope

| Capability | Required behavior | Done when |
| --- | --- | --- |
| Choose a topic | The creator sets a product or system name, engineering audience, learning goal, source scope, and requested question count. | A draft run records these inputs. |
| Collect sources | The local tool reads a selected local Git repository and local Markdown files. It keeps each file path and a SHA-256 fingerprint for every file, with Git commit recorded separately. | A creator can inspect which files were used. Unselected files are not included. |
| Draft with an AI agent | The project provides instructions and a documented output format for an external AI agent used by the creator. The agent creates questions, answers, explanations, and source references. | A draft can be produced from a real engineering example and imported without manual changes to the file format. |
| Check evidence | Each factual answer has at least one usable reference to its source. Missing or conflicting evidence is marked for review. | A draft without a required reference or a valid answer cannot be approved or shown to learners. |
| Engineering approval | An engineering reviewer reads a local draft file and marks each question `approved` or `rejected`, with the reviewer's name recorded. | Only questions marked `approved` with a reviewer name, review timestamp, and matching content digest can appear in a quiz. The local file records the review; it does not verify the person's identity. |
| Validate content | A local check validates required fields, valid answer choices, references, and approval state. | Invalid content produces an actionable error and cannot enter the approved quiz set. |
| Take a quiz | A local interface supports single-answer choice and multiple-answer choice. It shows a result after submission, then shows correct answers, explanations, and source references. | A learner can finish both kinds of questions on the local machine and review every answer. Multiple-answer questions are correct when the selected set matches the answer set. |
| Review after source changes | The local tool can compare recorded source fingerprints and list approved questions that cite a changed source. | A changed source is reported with the affected question IDs for engineering review. |

## Completion criteria

The team can complete this flow with its own local Git repository and Markdown files: choose sources and a learning goal; generate a draft locally with an AI agent; mark individual questions approved or rejected in a local file; validate the approved set; take a quiz with both supported question types; and see answers with evidence. A change to a cited source identifies affected questions for review.

The product must not publish an unsupported answer as a verified answer. The product must not include source access tokens in generated content or learner views. Use of an external AI model with private sources requires the team's own approval.

## Later phases

- Confluence collection and other remote source connectors.
- Learning pages, a general question-and-answer library, service relationship maps, and interactive AI chat.
- Quiz generation and review from a shared GUI; hosted model or paid AI service.
- Shared internal deployment, user accounts, access control by person, shared progress, and reporting.
- Tracks for sales and other audiences, with suitable sources, learning goals, and reviewers.
- Automatic scheduled collection, richer change detection, and automated review suggestions.

