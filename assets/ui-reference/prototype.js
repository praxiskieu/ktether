'use strict';

const referenceTopics = globalThis.ktetherReferenceTopics;
const main = document.querySelector('#main');
const learnerShell = document.querySelector('.learner-shell');
const preview = document.querySelector('#preview');
const navHome = document.querySelector('#nav-home');
const practiceMenu = document.querySelector('#practice-menu');
const practiceMenuToggle = practiceMenu.querySelector('summary');
const leaveDialog = document.querySelector('#confirm');
const cancelDialog = document.querySelector('#cancel-dialog');
const confirmDialog = document.querySelector('#confirm-dialog');
const practice = document.querySelector('#practice');
const practiceForm = document.querySelector('#practice-form');
const cancelPractice = document.querySelector('#cancel-practice');
const startPractice = document.querySelector('#start-practice');
const practiceLengthInput = document.querySelector('#practice-length-input');
const practiceTotal = document.querySelector('#practice-total');
const practiceFeedback = document.querySelector('#practice-feedback');
const examReview = document.querySelector('#exam-review-dialog');
const resultReview = document.querySelector('#result-review-dialog');
const resultReviewScroll = document.querySelector('#result-review-scroll');
const returnToExam = document.querySelector('#return-to-exam');
const examAnnouncement = document.querySelector('#exam-announcement');
const defaultQuestionCount = 50;
const examSecondsPerQuestion = 42;
const passingPercent = 80;
const outcomeLabels = { correct: 'Correct', incorrect: 'Incorrect', skipped: 'Skipped' };
const feedbackPreviews = { correct: 'correct', incorrect: 'feedback' };
const answerCountWords = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

let confirmAction;
let attempt;
let examClock;

function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function action(label, onClick, className) {
  const button = el('button', label, className);
  button.type = 'button';
  button.onclick = onClick;
  return button;
}

function outcomeMark(outcome) {
  const mark = el('span', undefined, 'outcome-mark');
  mark.dataset.outcome = outcome;
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

function questionCount(count) {
  return count + (count === 1 ? ' question' : ' questions');
}

function availableQuestionCount(topics) {
  return topics.reduce((sum, topic) => sum + topic.questions.length, 0);
}

function moveFocus() {
  main.focus();
  window.scrollTo(0, 0);
}

function navigateTo(destination) {
  if (attempt && !attempt.complete &&
    (attempt.mode === 'exam' || attempt.flags.size > 0 || attempt.answers.some((answer) => answer.length > 0))) {
    openDialog('Leave this attempt?', 'Your answers will be cleared.', 'Leave quiz', destination);
    return;
  }
  destination();
}

function showCatalogue() {
  renderCatalogue();
  moveFocus();
}

function setScreenLayout(layout) {
  const exam = layout === 'exam' || layout === 'exam-results';
  learnerShell.classList.toggle('exam-screen', exam);
  main.classList.toggle('exam-workspace', exam);
  main.classList.toggle('exam-results', layout === 'exam-results');
  main.classList.toggle('question-layout', layout === 'practice');
}

function resetCatalogue(screen) {
  stopExamClock();
  attempt = undefined;
  setScreenLayout('catalogue');
  preview.value = screen;
  navHome.setAttribute('aria-current', 'page');
}

function renderCatalogue() {
  resetCatalogue('catalogue');
  const heading = el('h1', 'Practice what matters');
  const intro = el('div', undefined, 'catalogue-intro');
  intro.append(heading, el('p', 'Explore reviewed quizzes and learn at your own pace.'));
  const search = el('input', undefined, 'catalogue-search');
  search.type = 'search';
  search.placeholder = 'Search topics, systems, or skills…';
  search.setAttribute('aria-label', 'Search topics, systems, or skills');
  search.setAttribute('aria-controls', 'available-topics');
  const searchBox = el('div', undefined, 'catalogue-search-box');
  searchBox.append(search);
  const count = el('p', undefined, 'catalogue-count');
  count.setAttribute('role', 'status');
  const searchRow = el('div', undefined, 'catalogue-search-row');
  searchRow.append(searchBox, count);

  const results = el('div', undefined, 'catalogue-results');
  results.id = 'available-topics';
  const list = el('ul', undefined, 'quiz-list');
  list.setAttribute('aria-label', 'Available topics');
  const icons = ['rollback', 'handoff', 'retry'];
  const entries = referenceTopics.map((topic, index) => {
    const row = el('li', undefined, 'quiz-row');
    const icon = el('span', undefined, 'topic-icon topic-icon-' + icons[index]);
    icon.setAttribute('aria-hidden', 'true');
    const description = el('div', undefined, 'topic-description');
    const metadata = el('p', undefined, 'quiz-meta');
    metadata.append(el('span', questionCount(topic.questions.length)), el('span', 'Reviewed', 'reviewed-badge'));
    description.append(
      el('h2', topic.title),
      el('p', topic.learningGoal),
      metadata,
    );
    const practiceButton = action('Practice', () => startQuickPractice(topic.title, [topic]), 'secondary topic-practice');
    practiceButton.setAttribute('aria-label', 'Practice ' + topic.title);
    const examButton = action('Exam', () => {
      startAttempt(topic.title + ' exam', questionsFrom(topic, defaultQuestionCount), 'exam');
    }, 'primary topic-exam');
    examButton.setAttribute('aria-label', 'Exam for ' + topic.title);
    examButton.disabled = topic.questions.length === 0;
    const actions = el('div', undefined, 'topic-actions');
    actions.append(practiceButton, examButton);
    row.append(icon, description, actions);
    return { row, searchable: [topic.title, topic.product, topic.audience, topic.learningGoal].join(' ').toLowerCase() };
  });
  const reviewNote = el('p', 'Reviewed means a human review was recorded. Reviewer identity and source freshness are unchecked.', 'review-note');
  const clearSearch = action('Clear search', () => {
    search.value = '';
    filterTopics();
    search.focus();
  }, 'primary');
  const noResults = catalogueStateCard('no-results', 'No topics match your search.', { button: clearSearch });

  function filterTopics() {
    const query = search.value.trim().toLowerCase();
    const matches = entries.filter(({ searchable }) => searchable.includes(query));
    count.textContent = matches.length + (matches.length === 1 ? ' topic' : ' topics');
    if (matches.length) {
      list.replaceChildren(...matches.map(({ row }) => row));
      results.replaceChildren(list, reviewNote);
    } else {
      results.replaceChildren(noResults);
    }
  }

  search.oninput = filterTopics;
  filterTopics();
  main.replaceChildren(intro, searchRow, results);
}

function balancedQuestions(topics, total) {
  const allocations = topics.map((topic) => ({ topic, count: 0 }));
  let remaining = Math.min(total, availableQuestionCount(topics));
  while (remaining > 0) {
    for (const allocation of allocations) {
      if (allocation.count === allocation.topic.questions.length) continue;
      allocation.count++;
      if (--remaining === 0) break;
    }
  }
  return allocations.flatMap(({ topic, count }) => questionsFrom(topic, count));
}

function startQuickPractice(title, topics) {
  startAttempt(title, balancedQuestions(topics, defaultQuestionCount));
}

function allocateQuestions(total, shares) {
  const quotas = shares.map((share, index) => ({
    index,
    whole: Math.floor(total * share / 100),
    remainder: total * share % 100,
  }));
  const counts = quotas.map(({ whole }) => whole);
  const remaining = total - counts.reduce((sum, count) => sum + count, 0);
  quotas.sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (const { index } of quotas.slice(0, remaining)) counts[index]++;
  return counts;
}

function setupTopicRow(topic) {
  const row = el('tr');
  const name = el('th');
  name.scope = 'row';
  const topicLabel = el('label', undefined, 'practice-topic-label');
  const topicText = el('span', topic.title);
  const questions = el('td', undefined, 'practice-plan');
  const share = el('td', undefined, 'practice-topic-share');
  name.append(topicLabel);
  row.append(name, questions, share);
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.disabled = topic.questions.length === 0;
  toggle.setAttribute('aria-label', topic.title);
  topicText.append(el('small', topic.questions.length + ' available', 'practice-topic-availability'));
  topicLabel.append(toggle, topicText);

  const percentage = el('input', undefined, 'practice-number');
  percentage.type = 'number';
  percentage.min = '1';
  percentage.max = '100';
  percentage.step = '1';
  percentage.setAttribute('aria-label', 'Percentage for ' + topic.title);
  const editor = el('span', undefined, 'practice-percentage');
  editor.append(percentage, el('span', '%'));
  const unused = el('span', '—');
  share.append(editor, unused);
  return { topic, row, toggle, percentage, questions, editor, unused };
}

function openCustomSetup({ mode = 'practice', topics = referenceTopics, sample = false } = {}) {
  const exam = mode === 'exam';
  const available = availableQuestionCount(topics);
  const title = exam ? 'Custom exam' : 'Custom practice';
  preview.value = sample ? 'exam-setup' : exam ? 'exam' : 'custom';
  practice.dataset.mode = mode;
  document.querySelector('#practice-title').textContent = title;
  document.querySelector('#practice-intro').textContent = exam
    ? 'Set a total, choose topics, and assign their shares. The timer starts when you begin.'
    : 'Set a total, then choose topics and their percentages.';
  startPractice.textContent = exam ? 'Begin exam' : 'Start practice';
  practiceLengthInput.value = exam ? String(Math.min(defaultQuestionCount, available)) : '';
  practiceLengthInput.max = String(available);
  document.querySelector('#practice-available').textContent = questionCount(available) +
    (sample ? ' available in this sample' : ' available');
  const timeLimit = document.querySelector('#exam-time-limit');
  timeLimit.hidden = !exam;
  const rows = topics.map(setupTopicRow);
  document.querySelector('#practice-topics').replaceChildren(...rows.map(({ row }) => row));
  practiceFeedback.textContent = '';

  function selectedRows() {
    return rows.filter(({ toggle }) => toggle.checked);
  }

  function setDefaultShares(selected) {
    if (selected.length === 0) return;
    const evenShare = Math.floor(100 / selected.length);
    const remaining = 100 % selected.length;
    selected.forEach(({ percentage }, index) => {
      percentage.value = String(evenShare + (index < remaining ? 1 : 0));
    });
  }

  function updateSummary() {
    const selected = selectedRows();
    const shares = selected.map(({ percentage }) => percentage.valueAsNumber);
    const assigned = shares.reduce((sum, share) => sum + (Number.isFinite(share) ? share : 0), 0);
    const wholeShares = shares.every((share) => Number.isInteger(share) && share >= 1 && share <= 100);
    const total = practiceLengthInput.valueAsNumber;
    const wholeTotal = Number.isSafeInteger(total) && total >= 1 && Number.isSafeInteger(total * 100);
    const counts = wholeTotal && total <= available && wholeShares && assigned === 100 ? allocateQuestions(total, shares) : [];
    if (exam) {
      timeLimit.textContent = wholeTotal && total <= available
        ? 'Time limit ' + formatExamDuration(total * examSecondsPerQuestion)
        : 'Time limit —';
    }
    const plan = selected.map(({ topic }, index) => ({ topic, count: counts[index] }));
    const byTopic = new Map(plan.map(({ topic, count }) => [topic, count]));
    for (const { topic, toggle, percentage, questions, editor, unused } of rows) {
      percentage.disabled = !toggle.checked;
      editor.hidden = !toggle.checked;
      unused.hidden = toggle.checked;
      questions.textContent = byTopic.get(topic) ?? '—';
    }

    const shortfall = plan.find(({ count, topic }) => count > topic.questions.length);
    let message = '';
    if (!wholeTotal) message = 'Enter a whole number of questions.';
    else if (total > available) message = 'Choose up to ' + questionCount(available) + '.';
    else if (selected.length === 0) message = 'Select at least one topic.';
    else if (!wholeShares) message = 'Enter a whole percentage from 1 to 100 for each selected topic.';
    else if (assigned !== 100) message = 'Topic percentages must add up to 100%.';
    else if (shortfall) message = shortfall.topic.title + ' has only ' + questionCount(shortfall.topic.questions.length) + ' available.';
    else if (plan.some(({ count }) => count === 0)) message = 'Adjust the total or shares so each selected topic gets at least one question.';

    practiceTotal.textContent = message ? 'Assigned: ' + assigned + '% of 100%' : '100% allocated · ' + questionCount(total) + ' planned';
    practiceTotal.parentElement.dataset.ready = String(!message);
    practiceFeedback.textContent = message;
    startPractice.disabled = Boolean(message);
    return plan;
  }

  practiceForm.oninput = ({ target }) => {
    const selected = selectedRows();
    if (rows.some(({ toggle }) => toggle === target)) {
      setDefaultShares(selected);
    } else if (selected.length === 2 && selected.some(({ percentage }) => percentage === target)) {
      const share = target.valueAsNumber;
      if (Number.isInteger(share) && share > 0 && share < 100) {
        const other = selected.find(({ percentage }) => percentage !== target);
        other.percentage.value = String(100 - share);
      }
    }
    updateSummary();
  };
  practiceForm.onsubmit = (event) => {
    event.preventDefault();
    const plan = updateSummary();
    if (startPractice.disabled) return;
    const sessionTitle = plan.length === 1 ? plan[0].topic.title + (exam ? ' exam' : '') : title;
    const items = plan.flatMap(({ topic, count }) => questionsFrom(topic, count));
    practice.close();
    startAttempt(sessionTitle, items, mode);
  };
  updateSummary();
  practice.showModal();
  practiceLengthInput.focus();
}

function questionsFrom(topic, count = topic.questions.length) {
  return topic.questions.slice(0, count).map((question) => ({ topic, question }));
}

function startAttempt(title, items, mode = 'practice') {
  stopExamClock();
  navHome.removeAttribute('aria-current');
  attempt = {
    mode,
    title,
    items,
    index: 0,
    answers: items.map(() => []),
    outcomes: items.map(() => null),
    flags: new Set(),
    complete: false,
  };
  if (mode === 'exam') {
    attempt.deadline = Date.now() + items.length * examSecondsPerQuestion * 1000;
    examClock = window.setInterval(updateExamClock, 250);
  }
  showQuestion();
  moveFocus();
}

function goToQuestion(index) {
  attempt.index = index;
  showQuestion().focus();
}

function formatExamDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remaining = seconds % 60;
  return [hours && hours + ' hr', minutes && minutes + ' min', remaining && remaining + ' sec'].filter(Boolean).join(' ');
}

function remainingExamSeconds() {
  return Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
}

function paintExamClock(clock, seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = formatNumber(Math.floor(seconds / 60) % 60);
  const digits = (hours ? hours + ':' : '') + minutes + ':' + formatNumber(seconds % 60);
  if (clock.textContent !== digits) clock.textContent = digits;
  clock.parentElement.dataset.low = seconds <= 60;
}

function stopExamClock() {
  window.clearInterval(examClock);
  examAnnouncement.textContent = '';
}

function updateExamClock() {
  if (attempt?.mode !== 'exam' || attempt.complete || attempt.expired) return;
  const seconds = remainingExamSeconds();
  if (seconds === 0) {
    attempt.expired = true;
    stopExamClock();
    if (leaveDialog.open) leaveDialog.close();
    showExamQuestion();
    openExamReview();
    return;
  }

  const clock = document.querySelector('#exam-clock');
  if (clock) paintExamClock(clock, seconds);
  if (seconds <= 60 && !attempt.warnedAboutTime) {
    attempt.warnedAboutTime = true;
    examAnnouncement.textContent = 'One minute or less remains.';
  }
}

function examHeader(title, active) {
  const header = el('div', undefined, active ? 'exam-header exam-header-live' : 'exam-header');
  header.append(el('h1', title));
  if (active) {
    const timer = el('div', undefined, 'exam-timer');
    const label = el('span', 'Time left');
    const clock = el('strong');
    clock.id = 'exam-clock';
    clock.setAttribute('role', 'timer');
    clock.setAttribute('aria-label', 'Exam time remaining');
    timer.append(label, clock);
    paintExamClock(clock, attempt.expired ? 0 : remainingExamSeconds());
    header.append(timer);
  }
  main.replaceChildren(header);
}

function questionNavigator() {
  const currentAttempt = attempt;
  const { items, flags, answers, index } = attempt;
  const panel = el('details', undefined, 'exam-navigator');
  panel.open = attempt.navigatorOpen ?? window.matchMedia('(min-width: 761px)').matches;
  panel.ontoggle = () => {
    if (panel.isConnected && attempt === currentAttempt) currentAttempt.navigatorOpen = panel.open;
  };
  const heading = el('summary', 'Exam progress');
  const count = el('span', undefined, 'navigator-count');
  count.setAttribute('role', 'status');
  heading.append(count);
  const progress = el('progress', undefined, 'navigator-progress');
  progress.max = items.length;
  progress.setAttribute('aria-label', 'Answered questions');
  const list = el('ol', undefined, 'navigator-grid');
  list.setAttribute('aria-label', 'Jump to question');
  const buttons = items.map((_, position) => {
    const entry = el('li');
    const number = formatNumber(position + 1);
    const button = action(number, () => goToQuestion(position), 'navigator-number');
    if (position === index) button.setAttribute('aria-current', 'step');
    entry.append(button);
    list.append(entry);
    return button;
  });
  panel.append(heading, progress, list, action('Review and submit', requestExamSubmission, 'primary navigator-finish'));
  function update() {
    let answered = 0;
    buttons.forEach((button, position) => {
      const hasAnswer = answers[position].length > 0;
      const flagged = flags.has(position);
      answered += Number(hasAnswer);
      button.dataset.answered = hasAnswer;
      button.dataset.flagged = flagged;
      button.setAttribute('aria-label',
        'Question ' + (position + 1) + (hasAnswer ? ', answered' : ', unanswered') + (flagged ? ', flagged' : ''));
    });
    progress.value = answered;
    const percent = Math.round(answered * 100 / items.length);
    count.textContent = answered + ' of ' + items.length + ' answered (' + percent + '%)';
  }
  update();
  return { panel, update };
}

function formatNumber(value) {
  return String(value).padStart(2, '0');
}

function showQuestion() {
  return attempt.mode === 'exam' ? showExamQuestion() : showPracticeQuestion();
}

function answerChoices(question, selected, outcome, lettered = false) {
  const single = question.type === 'single_answer';
  const choices = el('fieldset', undefined, 'answer-fieldset');
  const prompt = el('legend', question.prompt, 'question-prompt');
  prompt.id = 'question-prompt';
  choices.append(prompt);
  choices.disabled = Boolean(outcome) || (lettered && attempt.expired);
  if (!choices.disabled) {
    const count = question.correct.length;
    const hintText = single ? 'Choose one answer.' : `Choose ${answerCountWords[count - 1] ?? count} answers.`;
    const hint = el('p', hintText, 'answer-hint');
    hint.id = 'answer-hint';
    choices.setAttribute('aria-describedby', hint.id);
    choices.append(hint);
  }
  if (outcome) {
    const correct = el('span', 'Correct choice.');
    const incorrect = el('span', 'Incorrect choice.');
    correct.id = 'correct-choice';
    incorrect.id = 'incorrect-choice';
    correct.hidden = incorrect.hidden = true;
    choices.append(correct, incorrect);
  }
  question.choices.forEach((choice, choiceIndex) => {
    const label = el('label', undefined, 'answer-row');
    const input = el('input');
    input.type = single ? 'radio' : 'checkbox';
    input.name = 'answer';
    input.checked = selected.includes(choiceIndex);
    input.onchange = () => {
      if (lettered) {
        updateExamClock();
        if (attempt.expired) return;
      }
      if (single) selected.splice(0, selected.length, choiceIndex);
      else if (input.checked) selected.push(choiceIndex);
      else selected.splice(selected.indexOf(choiceIndex), 1);
    };

    const text = el('span', choice);
    const correct = outcome && question.correct.includes(choiceIndex);
    const grade = correct ? 'correct' : outcome && input.checked ? 'incorrect' : undefined;
    if (grade) {
      label.classList.add('answer-' + grade);
      input.setAttribute('aria-describedby', grade + '-choice');
    }

    label.append(input);
    if (lettered) {
      const letter = el('span', String.fromCharCode(65 + choiceIndex) + '.', 'choice-letter');
      letter.setAttribute('aria-hidden', 'true');
      const content = el('span', undefined, 'exam-choice');
      content.append(letter, text);
      label.append(content);
    } else label.append(text);
    if (grade) label.append(outcomeMark(grade));
    choices.append(label);
  });
  return choices;
}

function resultReviewNavigation(backLabel, onBack) {
  const { index, items } = attempt;
  const navigation = el('nav', undefined, 'question-navigation result-review-navigation');
  navigation.setAttribute('aria-label', 'Result review navigation');
  const previous = action('Previous question', () => goToQuestion(index - 1), 'secondary');
  const next = action('Next question', () => goToQuestion(index + 1), 'primary');
  previous.disabled = index === 0;
  next.disabled = index === items.length - 1;
  navigation.append(previous, action(backLabel, onBack, 'secondary'), next);
  return navigation;
}

function showPracticeQuestion() {
  const { title, items, index, answers, outcomes, complete } = attempt;
  const { topic, question } = items[index];
  const outcome = outcomes[index];
  const selected = answers[index];
  const single = question.type === 'single_answer';
  preview.value = complete ? 'practice-summary' : feedbackPreviews[outcome] ?? (single ? 'question' : 'multiple');
  setScreenLayout('practice');

  const position = el('div', undefined, 'practice-position-line');
  position.id = 'question-position';
  position.append(
    el('span', 'Question ' + (index + 1) + ' of ' + items.length, 'exam-position'),
    el('span', 'ID: ' + question.id, 'question-id'),
  );

  const panel = el('section', undefined, 'question-panel practice-question-panel');
  panel.tabIndex = -1;
  panel.setAttribute('aria-labelledby', position.id + ' question-prompt');
  const choices = answerChoices(question, selected, outcome);
  panel.append(position, choices);
  if (outcome) panel.append(answerFeedback(question, outcome));
  if (complete) panel.append(resultReviewNavigation('Back to summary', () => showPracticeSummary(index)));

  main.replaceChildren(el('h1', title));
  if (title !== topic.title) main.append(el('p', topic.title, 'result-context'));
  main.append(panel);
  if (complete) return panel;

  const navigation = el('nav', undefined, 'question-navigation');
  navigation.setAttribute('aria-label', 'Question navigation');
  const previous = action('Previous', () => goToQuestion(index - 1), 'secondary');
  previous.disabled = index === 0;
  const forward = el('div', undefined, 'practice-question-actions');
  if (!outcome) {
    const submit = action('Submit answer', () => {
      outcomes[index] = gradeAnswer(question, selected);
      showPracticeQuestion().querySelector('#answer-outcome').focus();
    }, 'primary');
    submit.disabled = selected.length === 0;
    choices.addEventListener('change', () => { submit.disabled = selected.length === 0; });
    forward.append(submit);
  } else if (index + 1 < items.length) {
    forward.append(action('Next question', () => goToQuestion(index + 1), 'primary'));
  } else {
    forward.append(action('View summary', () => {
      attempt.complete = true;
      showPracticeSummary();
    }, 'primary'));
  }
  navigation.append(previous, forward);
  main.append(navigation, el('p', 'Reloading or closing this tab clears your attempt.', 'review-note'));
  return panel;
}

function showExamQuestion() {
  const { title, items, index, answers, outcomes, complete } = attempt;
  const { topic, question } = items[index];
  const outcome = complete ? outcomes[index] : undefined;
  const questionContext = complete ? topic.title + ' · ' + question.id : topic.title;
  preview.value = complete ? attempt.resultPreview ?? 'summary' : attempt.previewWorkspace ? 'workspace' : 'exam';
  setScreenLayout('exam');

  const metadata = el('div', undefined, 'exam-question-meta');
  const position = el('span', 'Question ' + (index + 1) + ' of ' + items.length, 'exam-position');
  position.id = 'question-position';
  metadata.append(position);
  const panel = el('section', undefined, 'question-panel exam-question');
  panel.tabIndex = -1;
  panel.setAttribute('aria-labelledby', position.id + ' question-prompt');
  const choices = answerChoices(question, answers[index], outcome, true);
  panel.append(metadata, el('p', questionContext, 'question-type'), choices);

  examHeader(title, !complete);
  if (complete) {
    panel.append(answerFeedback(question, outcome), resultReviewNavigation('Back to results', () => showExamResults(index)));
    main.append(panel);
    return panel;
  }

  const navigation = el('nav', undefined, 'question-navigation');
  navigation.setAttribute('aria-label', 'Question navigation');
  const previous = action('Previous', () => goToQuestion(index - 1), 'secondary');
  previous.disabled = index === 0;
  const forward = index + 1 < items.length
    ? action('Next question', () => goToQuestion(index + 1), 'primary')
    : action('Review and submit', requestExamSubmission, 'primary');
  navigation.append(previous, forward);

  const navigator = questionNavigator();
  const flag = action('Flag question', () => {
    updateExamClock();
    if (attempt.expired) return;
    if (attempt.flags.has(index)) attempt.flags.delete(index);
    else attempt.flags.add(index);
    flag.setAttribute('aria-pressed', String(attempt.flags.has(index)));
    navigator.update();
  }, 'secondary exam-flag');
  flag.setAttribute('aria-pressed', String(attempt.flags.has(index)));
  flag.disabled = Boolean(attempt.expired);
  metadata.append(flag);
  choices.addEventListener('change', navigator.update);
  panel.append(navigation);
  const workspace = el('div', undefined, 'exam-grid');
  workspace.append(panel, navigator.panel);
  if (attempt.expired) {
    const locked = el('div', undefined, 'exam-time-up');
    const submit = action('Review and submit', requestExamSubmission, 'primary');
    submit.id = 'expired-exam-submit';
    locked.append(el('p', 'Time is up. Your answers are locked.'), submit);
    main.append(locked);
  }
  main.append(workspace);
  return panel;
}

function openDialog(title, message, label, onConfirm) {
  document.querySelector('#confirm-title').textContent = title;
  document.querySelector('#confirm-copy').textContent = message;
  confirmDialog.textContent = label;
  confirmAction = onConfirm;
  leaveDialog.showModal();
  cancelDialog.focus();
}

function gradeAnswer({ correct }, answer) {
  const exactMatch = correct.length === answer.length && correct.every((choice) => answer.includes(choice));
  return exactMatch ? 'correct' : 'incorrect';
}

function requestExamSubmission() {
  updateExamClock();
  if (!examReview.open) openExamReview();
}

function openExamReview() {
  const { answers, flags, expired } = attempt;
  const blanks = answers.filter((answer) => answer.length === 0).length;
  const heading = document.querySelector('#exam-review-title');
  heading.textContent = expired ? 'Time is up' : 'Review your exam';
  const progress = blanks ? questionCount(blanks) + ' unanswered.' : 'All questions answered.';
  const flagged = flags.size ? questionCount(flags.size) + ' flagged.' : '';
  const message = expired ? 'Answers are locked. Submit to see your results.' :
    blanks || flags.size ? 'Select a question to revisit it before submitting.' : 'Submit when you’re ready.';
  document.querySelector('#exam-review-copy').textContent = [progress, flagged, message].filter(Boolean).join(' ');

  const links = document.querySelector('#exam-review-links');
  links.replaceChildren();
  answers.forEach((answer, index) => {
    const isFlagged = flags.has(index);
    if (answer.length > 0 && !isFlagged) return;
    const status = [answer.length === 0 ? 'Unanswered' : '', isFlagged ? 'Flagged' : ''].filter(Boolean).join(' · ');
    const item = el('li');
    const button = action('Question ' + (index + 1) + ' · ' + status, () => {
      examReview.close();
      goToQuestion(index);
    }, 'secondary');
    item.append(button);
    links.append(item);
  });
  links.hidden = !links.hasChildNodes();
  returnToExam.textContent = expired ? 'Review locked answers' : 'Keep answering';
  if (!examReview.open) examReview.showModal();
  if (expired) heading.focus();
  else returnToExam.focus();
}

function finishExam() {
  if (attempt.complete) return;
  stopExamClock();
  attempt.outcomes = attempt.items.map(({ question }, index) => {
    const answer = attempt.answers[index];
    if (answer.length === 0) return 'skipped';
    return gradeAnswer(question, answer);
  });
  attempt.complete = true;
  showExamResults();
}

function answerFeedback(question, outcome) {
  const feedback = el('section', undefined, 'answer-feedback answer-' + outcome);
  const heading = el('h2', outcomeLabels[outcome]);
  heading.prepend(outcomeMark(outcome));
  heading.id = 'answer-outcome';
  heading.tabIndex = -1;
  const explanation = el('p', question.explanation);
  explanation.id = 'answer-explanation';
  heading.setAttribute('aria-describedby', explanation.id);
  feedback.append(heading);
  if (outcome === 'skipped') feedback.append(el('p', 'This question was unanswered.'));
  feedback.append(el('h3', 'Explanation'), explanation);

  const evidence = el('details', undefined, 'result-evidence');
  const file = el('p');
  file.append(el('code', question.evidence.file));
  const version = el('p', 'Recorded version: ');
  version.append(el('code', 'sha256:… (illustrative)'));
  evidence.append(
    el('summary', 'Source evidence'),
    file,
    el('p', question.evidence.location),
    version,
    el('p', 'Freshness unchecked. Open the original document outside this app.'),
  );
  feedback.append(evidence);
  return feedback;
}

function reviewQuestionsButton(label, mixed) {
  const button = action(label, () => openResultReview(button, mixed), 'primary');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', resultReview.id);
  return button;
}

function practiceReviewDetail(question, selected) {
  const detail = el('div', undefined, 'practice-review-detail');
  const choices = el('dl', undefined, 'practice-review-choices');
  for (const [heading, indices] of [['Your choices', selected], ['Correct choices', question.correct]]) {
    const group = el('div');
    const value = el('dd');
    const list = el('ul');
    for (const index of indices) list.append(el('li', question.choices[index]));
    value.append(indices.length ? list : 'None');
    group.append(el('dt', heading), value);
    choices.append(group);
  }
  const explanation = el('p');
  explanation.append(el('strong', 'Explanation: '), question.explanation);
  detail.append(choices, explanation);
  return detail;
}

function buildReviewTable({ mixed, reviewedIndex, onReview, detailed = false }) {
  const { items, answers, outcomes, flags, mode } = attempt;
  const table = el('table', undefined, 'summary-table');
  table.setAttribute('aria-label', 'Review questions');
  const tableHeading = table.createTHead().insertRow();
  for (const label of ['No.', 'Question', 'Result']) {
    const column = el('th', label);
    column.scope = 'col';
    tableHeading.append(column);
  }
  const body = table.createTBody();
  let returnFocus;
  items.forEach(({ topic, question }, index) => {
    const outcome = outcomes[index] ?? 'skipped';
    const row = body.insertRow();
    row.insertCell().textContent = index + 1;
    const questionCell = row.insertCell();
    const questionButton = action(question.prompt, () => onReview(index), 'text-action summary-question');
    const context = [mixed ? topic.title : '', 'ID ' + question.id, flags.has(index) ? 'Flagged' : ''].filter(Boolean);
    const metadata = el('span', context.join(' · '), 'summary-topic');
    if (mode === 'practice') {
      const prompt = el('span', question.prompt, 'summary-question-prompt');
      prompt.id = 'practice-review-prompt-' + index;
      metadata.id = 'practice-review-context-' + index;
      questionButton.setAttribute('aria-labelledby', prompt.id);
      questionButton.setAttribute('aria-describedby', metadata.id);
      questionButton.replaceChildren(prompt, metadata);
      questionCell.append(questionButton);
    } else questionCell.append(questionButton, metadata);
    row.insertCell().append(el('span', outcomeLabels[outcome], 'summary-outcome answer-' + outcome));
    if (detailed) {
      const detail = body.insertRow().insertCell();
      detail.colSpan = 3;
      detail.className = 'practice-review-detail-cell';
      detail.append(practiceReviewDetail(question, answers[index]));
    }
    if (reviewedIndex === index) returnFocus = questionButton;
  });
  return { table, returnFocus };
}

function openResultReview(trigger, mixed, reviewedIndex) {
  const { table, returnFocus } = buildReviewTable({
    mixed,
    reviewedIndex,
    onReview: (index) => {
      resultReview.close();
      goToQuestion(index);
    },
  });
  resultReviewScroll.replaceChildren(table);
  trigger.focus();
  resultReview.showModal();
  resultReviewScroll.scrollTop = 0;
  returnFocus?.focus();
}

function resultMetric(label, value) {
  const metric = el('div', undefined, 'exam-metric');
  metric.append(el('dt', label), el('dd', value));
  return metric;
}

function summaryContext() {
  const { title, items } = attempt;
  const topics = new Set(items.map(({ topic }) => topic));
  const mixed = topics.size > 1;
  const { product, audience, contentVersion } = items[0].topic;
  const context = mixed ? title + ' · ' + topics.size + ' topics' :
    [title, product, audience, 'Version ' + contentVersion].join(' · ');
  return { mixed, context };
}

function showPracticeSummary(reviewedIndex) {
  setScreenLayout('practice');
  preview.value = 'practice-summary';
  const { title, items, outcomes } = attempt;
  const { mixed, context } = summaryContext();
  const correct = outcomes.filter((outcome) => outcome === 'correct').length;
  const heading = el('h1', 'Practice summary');
  heading.tabIndex = -1;
  heading.setAttribute('aria-describedby', 'practice-score');
  const score = el('p', undefined, 'result-score');
  score.id = 'practice-score';
  score.append(el('strong', correct + '/' + items.length), ' questions correct');

  const review = el('div', undefined, 'summary-table-scroll practice-summary-review');
  review.id = 'practice-summary-review';
  review.tabIndex = 0;
  review.setAttribute('role', 'region');
  review.setAttribute('aria-label', 'Review questions');
  const reviewButton = action('Show details', () => {
    attempt.practiceSummaryDetailed = !attempt.practiceSummaryDetailed;
    renderReview();
  }, 'primary');
  reviewButton.setAttribute('aria-controls', review.id);
  const actions = el('div', undefined, 'summary-actions practice-summary-actions');
  actions.append(reviewButton, action('Try again', () => startAttempt(title, items), 'secondary'));

  function renderReview(focusIndex) {
    const detailed = Boolean(attempt.practiceSummaryDetailed);
    const { table, returnFocus } = buildReviewTable({
      mixed,
      reviewedIndex: focusIndex,
      detailed,
      onReview: goToQuestion,
    });
    reviewButton.textContent = detailed ? 'Show minimal' : 'Show details';
    reviewButton.setAttribute('aria-expanded', String(detailed));
    review.replaceChildren(table);
    review.scrollTop = 0;
    returnFocus?.focus();
  }

  const summaryHeader = el('div', undefined, 'practice-summary-header');
  summaryHeader.append(
    heading,
    el('p', context, 'result-context'),
    score,
    actions,
  );
  main.replaceChildren(summaryHeader, review);
  renderReview(reviewedIndex);
  if (reviewedIndex === undefined) heading.focus();
}

function showExamResults(reviewedIndex) {
  setScreenLayout('exam-results');
  preview.value = attempt.resultPreview ?? 'summary';
  const { title, items, outcomes } = attempt;
  const { mixed, context } = summaryContext();
  const correct = outcomes.filter((outcome) => outcome === 'correct').length;
  const incorrect = outcomes.filter((outcome) => outcome === 'incorrect').length;
  const skipped = items.length - correct - incorrect;
  const passed = correct * 100 >= passingPercent * items.length;
  const percentage = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
  const score = percentage.format(correct / items.length);

  const heading = el('h1', 'Exam results');
  heading.tabIndex = -1;
  heading.setAttribute('aria-describedby', 'practice-score');
  const card = el('section', undefined, 'exam-result-card');
  const scoreDescription = el('p', score + ', ' + correct + ' of ' + items.length + ' correct. Pass mark ' + passingPercent + '%.');
  scoreDescription.id = 'practice-score';
  scoreDescription.hidden = true;
  const ring = el('div', undefined, 'exam-score-ring');
  ring.style.setProperty('--score', (correct / items.length * 100) + '%');
  ring.append(el('strong', score));
  const stats = el('div', undefined, 'exam-result-stats');
  const verdict = el('p', passed ? 'Passed' : 'Did not pass', 'exam-verdict ' + (passed ? 'answer-correct' : 'answer-incorrect'));
  verdict.prepend(outcomeMark(passed ? 'correct' : 'incorrect'));
  const metrics = el('dl', undefined, 'exam-metrics');
  metrics.append(resultMetric('Correct', correct), resultMetric('Incorrect', incorrect));
  if (skipped) metrics.append(resultMetric('Skipped', skipped));
  stats.append(verdict, el('p', 'Pass mark: ' + passingPercent + '%', 'pass-mark'), metrics);
  const scoreLayout = el('div', undefined, 'exam-score-layout');
  scoreLayout.append(ring, stats);

  const reviewButton = reviewQuestionsButton('See details', mixed);
  const actions = el('div', undefined, 'summary-actions exam-result-actions');
  actions.append(
    reviewButton,
    action('Try again', () => startAttempt(title, items, 'exam'), 'secondary'),
  );
  card.append(heading, el('p', context, 'result-context'), scoreDescription, scoreLayout, actions);
  main.replaceChildren(card);
  if (reviewedIndex === undefined) heading.focus();
  else openResultReview(reviewButton, mixed, reviewedIndex);
}

function catalogueStateCard(kind, heading, { description, button } = {}) {
  const box = el('section', undefined, 'catalogue-state surface');
  box.dataset.state = kind;
  const icon = el('span', undefined, 'catalogue-state-icon');
  icon.setAttribute('aria-hidden', 'true');
  if (kind === 'error') icon.append(outcomeMark('incorrect'));
  const copy = el('div');
  copy.append(el(kind === 'no-results' ? 'h2' : 'h1', heading));
  if (kind === 'loading') copy.setAttribute('role', 'status');
  if (kind === 'error') copy.setAttribute('role', 'alert');
  if (description) copy.append(el('p', description));
  box.append(icon, copy);
  if (button) box.append(button);
  return box;
}

function renderCatalogueState(kind) {
  resetCatalogue(kind);
  const heading = { loading: 'Loading quizzes…', empty: 'No quizzes available', error: 'Could not load the quiz catalogue' }[kind];
  const description = kind === 'empty' ? 'Export a reviewed quiz to add it to the catalogue.' : undefined;
  const button = kind === 'loading' ? undefined : action(kind === 'empty' ? 'Reload catalogue' : 'Try again', showCatalogue, 'primary');
  main.replaceChildren(catalogueStateCard(kind, heading, { description, button }));
  moveFocus();
}

function startSampleExam() {
  const examples = referenceTopics.flatMap((topic) => questionsFrom(topic));
  const items = Array.from({ length: 50 }, (_, index) => examples[(index + 1) % examples.length]);
  startAttempt('All topics exam', items, 'exam');
}

function examSetupPreviewTopics() {
  const sizes = [20, 40, 15];
  return referenceTopics.map((topic, index) => ({
    ...topic,
    questions: Array.from({ length: sizes[index] }, (_, position) => topic.questions[position % topic.questions.length]),
  }));
}

function previewCustomSetup(screen) {
  showCatalogue();
  const mode = screen === 'custom' ? 'practice' : 'exam';
  const sample = screen === 'exam-setup';
  openCustomSetup({ mode, sample, topics: sample ? examSetupPreviewTopics() : referenceTopics });
}

function previewPracticeQuestion(screen) {
  const topic = referenceTopics.at(-1);
  startAttempt(topic.title, questionsFrom(topic));
  if (screen === 'question') return;
  attempt.answers = [[0], screen === 'feedback' ? [0, 2] : [0, 1]];
  attempt.outcomes[0] = 'correct';
  if (screen !== 'multiple') {
    attempt.outcomes[1] = gradeAnswer(topic.questions[1], attempt.answers[1]);
  }
  goToQuestion(1);
}

function previewPracticeSummary() {
  startQuickPractice('All topics', referenceTopics);
  attempt.answers = [[0], [0, 1], [1], [0, 1], [1], [0, 2]];
  attempt.outcomes = attempt.items.map(({ question }, index) => gradeAnswer(question, attempt.answers[index]));
  attempt.complete = true;
  showPracticeSummary();
}

function previewExamQuestion() {
  startSampleExam();
  const currentIndex = 11;
  attempt.previewWorkspace = true;
  for (let index = 0; index < currentIndex; index++) {
    attempt.answers[index] = [...attempt.items[index].question.correct];
  }
  attempt.flags = new Set([4, 13]);
  goToQuestion(currentIndex);
}

function previewExamResults(screen) {
  startSampleExam();
  const correctCount = screen === 'summary' ? 40 : 30;
  attempt.resultPreview = screen;
  attempt.answers = attempt.items.map(({ question }, index) => index < correctCount
    ? [...question.correct]
    : [question.choices.findIndex((_, choice) => !question.correct.includes(choice))]);
  finishExam();
}

function startAllTopicsPractice() {
  startQuickPractice('All topics', referenceTopics);
}

const previewScreens = {
  catalogue: showCatalogue,
  custom: previewCustomSetup,
  all: startAllTopicsPractice,
  question: previewPracticeQuestion,
  multiple: previewPracticeQuestion,
  feedback: previewPracticeQuestion,
  correct: previewPracticeQuestion,
  'practice-summary': previewPracticeSummary,
  exam: previewCustomSetup,
  'exam-setup': previewCustomSetup,
  workspace: previewExamQuestion,
  summary: previewExamResults,
  'below-pass': previewExamResults,
  loading: renderCatalogueState,
  empty: renderCatalogueState,
  error: renderCatalogueState,
};

function selectPractice(destination) {
  practiceMenuToggle.focus();
  practiceMenu.open = false;
  navigateTo(destination);
}

preview.onchange = () => previewScreens[preview.value](preview.value);
navHome.onclick = () => navigateTo(showCatalogue);
document.querySelector('#brand-home').onclick = navHome.onclick;
document.querySelector('#nav-practice-all').onclick = () => selectPractice(startAllTopicsPractice);
document.querySelector('#nav-custom').onclick = () => selectPractice(() => {
  renderCatalogue();
  openCustomSetup();
});
document.querySelector('#nav-exam').onclick = () => navigateTo(() => {
  renderCatalogue();
  openCustomSetup({ mode: 'exam' });
});

practiceMenu.onkeydown = (event) => {
  if (event.key !== 'Escape' || !practiceMenu.open) return;
  event.preventDefault();
  practiceMenu.open = false;
  practiceMenuToggle.focus();
};
document.addEventListener('click', (event) => {
  if (practiceMenu.open && !practiceMenu.contains(event.target)) practiceMenu.open = false;
});

cancelDialog.onclick = () => leaveDialog.close();
confirmDialog.onclick = () => {
  leaveDialog.close();
  confirmAction();
};
cancelPractice.onclick = () => practice.close();
returnToExam.onclick = () => {
  examReview.close();
  if (attempt?.expired) document.querySelector('#expired-exam-submit')?.focus();
};
document.querySelector('#submit-exam').onclick = () => {
  examReview.close();
  finishExam();
};
examReview.onclose = () => {
  const focused = document.activeElement;
  if (attempt?.expired && !attempt.complete && (focused === main || !main.contains(focused))) {
    document.querySelector('#expired-exam-submit')?.focus();
  }
};
practice.onclose = () => {
  if (!practice.open && !attempt) preview.value = 'catalogue';
};
resultReview.onclose = () => {
  if (!resultReview.open) resultReviewScroll.replaceChildren();
};

function retainDialogFocus(event) {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
  const controls = [...event.currentTarget.querySelectorAll(
    'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
  )];
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && event.target === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && event.target === last) {
    event.preventDefault();
    first.focus();
  }
}

for (const dialog of [leaveDialog, practice, examReview, resultReview]) {
  dialog.addEventListener('keydown', retainDialogFocus);
}
document.addEventListener('visibilitychange', updateExamClock);

const hash = window.location.hash.slice(1);
const startingScreen = hash === 'results' ? 'summary' : hash;
if (startingScreen !== 'catalogue' && Object.hasOwn(previewScreens, startingScreen)) {
  previewScreens[startingScreen](startingScreen);
} else {
  renderCatalogue();
}
