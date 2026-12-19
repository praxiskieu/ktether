# Product Vision

## Product in one sentence

Ktether - KnowledgeTether helps engineering teams use selected internal sources to create, review, and take quizzes that check understanding of a product or system.

## Problem

Engineers joining a product or team may need to learn from code repositories, Confluence, runbooks, and other documents. The information is spread across sources and can change over time. It takes effort to write useful questions, check their answers, and keep them tied to current evidence.

## Target users

- **Quiz creator:** A team member who selects sources, an engineering audience, and a learning goal, then uses an AI agent on their own machine to draft questions and answers.
- **Engineering reviewer:** A member of the engineering team who checks the draft questions, answers, explanations, and sources. Engineering approval is required before a quiz is ready to use.
- **Learner:** An engineer who takes an approved quiz and reviews the explanations and source references.

The MVP is for an engineering team. The data model should allow different audiences later, but the MVP does not need a sales track or support for another profession.

## Value

- Turn selected internal knowledge into questions that match an engineering learning goal.
- Give reviewers evidence for each answer, so they can reject unsupported or outdated questions.
- Let engineers check what they understand and see why an answer is correct.
- Make it possible to identify questions that need review after their source changes.

## Product approach

1. On one person's local machine, the creator selects the product or system, the learner audience, the learning goal, and the sources to use.
2. Local tooling collects the selected sources and records their locations and versions when available.
3. The creator uses a local AI agent, together with this project's instructions and output format, to draft quiz questions, answers, explanations, and source references.
4. The engineering team reviews the draft. A question becomes approved only after engineering approval.
5. Local validation checks the question format and required source references. The local quiz interface uses approved content only.
6. The learner takes the quiz on that machine and can read the explanation and source references after answering.

If the sources do not support an answer, the agent must mark the question for review instead of inventing an answer. Running an agent locally does not by itself mean that its AI model runs locally; the team must choose an AI service that is allowed to process the selected sources.

## MVP boundary

The MVP runs on one person's local machine. It supports local AI-assisted quiz drafting, engineering review and approval, validation, and taking approved quizzes locally.

The learner interface shows quizzes, answers after submission, explanations, and source references. It does not need separate learning pages, a general question-and-answer library, a service relationship map, or a chat interface.

The MVP does not require an internal web deployment, accounts, cross-device progress, AI generation from the interface, an AI service sold by this product, or tracks for non-engineering roles. Future roles can reuse the source and quiz format with their own goals, instructions, and reviewers.

## How to judge the MVP

In an internal trial, check that the creator can select real engineering sources and produce a draft; engineering reviewers can approve or reject each question with its evidence; only approved questions appear in the local quiz; and a learner can complete the quiz and understand the correct answers from the explanations and sources.

When a source changes, the team should be able to identify the questions that cite it for review. Use the selected pilot targets in `MVP_REVIEW_DECISIONS.md` and reassess them against measured trial results. Ten thousand GitHub stars is an adoption ambition; repeat team usage and useful outside contributions guide the roadmap in `MVP_DELIVERY_PLAN.md`.
