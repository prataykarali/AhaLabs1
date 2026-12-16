import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyStudyResourceUrl,
  decodeDuckDuckGoUrl,
  extractSyllabusHeuristic,
  extractTopicKeywords,
  type ScrapedPageResult,
} from './scraperAndTavily';

test('extractTopicKeywords strips conversational filler so image and topic searches work with no URL', () => {
  assert.equal(
    extractTopicKeywords('Explain how Convolutional Neural Networks turn raw RGB pixels into bounding boxes'),
    'Convolutional Neural Networks RGB pixels'
  );
  assert.equal(
    extractTopicKeywords('Walk through CAP Theorem and Raft Leader Election!'),
    'CAP Theorem Raft Leader Election'
  );
  assert.equal(extractTopicKeywords('https://example.com Dijkstra shortest path'), 'Dijkstra shortest path');
});

test('decodeDuckDuckGoUrl unwraps redirect targets and rejects unsafe schemes', () => {
  const unwrapped = decodeDuckDuckGoUrl('/l/?uddg=https%3A%2F%2Freact.dev%2Flearn&rut=abc');
  assert.equal(unwrapped, 'https://react.dev/learn');

  assert.equal(decodeDuckDuckGoUrl('javascript:alert(1)'), null);
  assert.equal(decodeDuckDuckGoUrl('//duckduckgo.com/l/?uddg=ftp%3A%2F%2Fbad.example'), null);
});

test('classifyStudyResourceUrl assigns video, docs, exercise, or article accurately', () => {
  assert.equal(classifyStudyResourceUrl('https://www.youtube.com/watch?v=123'), 'video');
  assert.equal(classifyStudyResourceUrl('https://developer.mozilla.org/en-US/docs/Web'), 'docs');
  assert.equal(classifyStudyResourceUrl('https://github.com/facebook/react'), 'exercise');
  assert.equal(classifyStudyResourceUrl('https://martinfowler.com/articles/microservices.html'), 'article');
});

test('extractSyllabusHeuristic parses course code, topics, deadlines, and traps without an API key', () => {
  const scraped: ScrapedPageResult = {
    url: 'https://ocw.mit.edu/courses/cs-301',
    title: 'CS 301: Distributed Systems & Consensus',
    headings: ['Week 1: Lamport Clocks', 'Week 2: Raft Consensus', 'Exam Schedule'],
    extractedText:
      'Week 1: Lamport Clocks\nWeek 2: Raft Consensus\nImportant warning: Midterm exam traps cover split-brain partitions.\n2026-10-18 Midterm Exam on Consensus',
    links: [],
    engine: 'adaptive-dom',
  };

  const result = extractSyllabusHeuristic(scraped);
  assert.equal(result.courseCode, 'CS 301');
  assert.ok(result.topics.includes('Week 1: Lamport Clocks'));
  assert.ok(result.traps.some((t) => t.toLowerCase().includes('midterm')));
  assert.equal(result.deadlines[0]?.dueDate, '2026-10-18');
  assert.equal(result.deadlines[0]?.kind, 'exam');
});
