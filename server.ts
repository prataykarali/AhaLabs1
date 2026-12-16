  // 5-9b. Keyless Live Web Topic Research & Images (No URL required!)
  app.post('/api/research/topic', rateLimit(60), async (req, res) => {
    try {
      const { topic } = req.body as { topic?: string };
      if (!topic?.trim()) {
        return res.status(400).json({ message: 'Please enter a topic to research.' });
      }
      const audit = await auditTextWithGoldfish(topic, { ctx: getNvidiaCtx(req), deepModelCheck: false });
      if (!audit.safe) {
        return res.status(400).json({ errorCode: 'EGM_SECURITY_BLOCK', message: audit.reason });
      }
      const info = await fetchKeylessTopicInfo(topic.trim());
      res.json({ info });
    } catch (err) {
      sendRouteError(res, err);
    }
  });

  app.post('/api/college/research-topic', rateLimit(40), async (req, res) => {
    try {
      const { topic } = req.body as { topic?: string };
      if (!topic?.trim()) {
        return res.status(400).json({ message: 'Please enter a course or study topic.' });
      }
      const audit = await auditTextWithGoldfish(topic, { ctx: getNvidiaCtx(req), deepModelCheck: false });
      if (!audit.safe) {
        return res.status(400).json({ errorCode: 'EGM_SECURITY_BLOCK', message: audit.reason });
      }

      const info = await fetchKeylessTopicInfo(topic.trim());
      const cleanKeywords = info.keywords || extractTopicKeywords(topic.trim()) || topic.trim();
      const codeMatch = topic.match(/\b([A-Z]{2,5}[-\s]?\d{3,4}[A-Z]?)\b/i);
      const fallbackCode = codeMatch ? codeMatch[1].toUpperCase() : 'STUDY-101';

      let extracted: {
        title?: string;
        code?: string;
        topics?: string[];
        traps?: string[];
      } | null = null;

      try {
        const { content } = await callNvidiaChat({
          role: 'tutor_fast',
          timeoutMs: 9_000,
          maxTokens: 1200,
          ctx: getNvidiaCtx(req),
          messages: [
            { role: 'system', content: 'Output strictly valid JSON only.' },
            {
              role: 'user',
              content: `Build a concise college exam study syllabus from this topic and live web facts:
Topic: "${topic.trim()}"
Live Web Summary: ${info.summary || cleanKeywords}
Facts: ${info.facts.join(' | ')}
Return JSON:
{
  "title": "Course or subject title",
  "code": "${fallbackCode}",
  "topics": ["5 to 7 testable subtopics"],
  "traps": ["3 classic exam traps or edge cases"]
}`,
            },
          ],
        });
        extracted = extractJsonFromText(content);
      } catch {
        extracted = null;
      }

      const course: CollegeCourse = {
        id: `topic_${Date.now()}`,
        title: extracted?.title || topic.trim(),
        code: extracted?.code || fallbackCode,
        sourceType: 'url',
        sourceUrl: info.resources[0]?.url,
        deadlines: [],
        topics:
          extracted?.topics?.length
            ? extracted.topics
            : [cleanKeywords, ...info.resources.map((r) => r.title.slice(0, 48))].slice(0, 6),
        traps:
          extracted?.traps?.length
            ? extracted.traps
            : [
                info.facts[0] || `Verify core definitions and edge cases for ${cleanKeywords}.`,
                'Distinguish asymptotic/boundary cases when solving timed exam problems.',
              ],
      };

      res.json({ course, info });
    } catch (err) {
      sendRouteError(res, err);
    }
  });

  // Backwards-compatible aliases matching CollegeMcpHub client endpoints
  app.post('/api/college/moodle', async (req, res) => {
    const body = req.body as { siteUrl?: string; moodleUrl?: string; token?: string; platform?: 'moodle' | 'canvas' };
    const targetSiteUrl = (body.siteUrl || body.moodleUrl || '').trim();
    const token = (body.token || '').trim();
    if (!targetSiteUrl || !token) {
      return res.status(400).json({ message: 'Both Moodle URL and REST token are required.' });
    }
    try {
      const urlAudit = await auditUrlWithGoldfish(targetSiteUrl);
      if (!urlAudit.safe) {
        return res.status(400).json({ errorCode: 'EGM_SECURITY_BLOCK', message: urlAudit.reason });
      }
      const parsedSiteUrl = await assertSafeExternalUrl(targetSiteUrl);
      const cleanBase = parsedSiteUrl.origin;
      const infoUrl = `${cleanBase}/webservice/rest/server.php?wstoken=${encodeURIComponent(
        token
      )}&wsfunction=core_webservice_get_site_info&moodlewsrestformat=json`;
      const infoRes = await fetchSafeExternal(infoUrl, { signal: AbortSignal.timeout(10000) });
      const infoJson = (await infoRes.json()) as { userid?: number; exception?: string; message?: string };
      if (!infoRes.ok || infoJson.exception || !infoJson.userid) {
        return res.status(401).json({
          errorCode: 'INVALID_KEY',
          message: infoJson.message || 'Moodle token could not be verified.',
        });
      }
      const coursesUrl = `${cleanBase}/webservice/rest/server.php?wstoken=${encodeURIComponent(
        token
      )}&wsfunction=core_enrol_get_users_courses&userid=${infoJson.userid}&moodlewsrestformat=json`;
      const coursesRes = await fetchSafeExternal(coursesUrl, { signal: AbortSignal.timeout(10000) });
      const rawCourses = (await coursesRes.json()) as Array<{ id: number; fullname?: string; shortname?: string }>;
      const courses: CollegeCourse[] = (Array.isArray(rawCourses) ? rawCourses : []).slice(0, 8).map((c) => ({
        id: `moodle_${c.id}`,
        title: c.fullname || `Course ${c.id}`,
        code: c.shortname || `MDL-${c.id}`,
        sourceType: 'moodle',
        sourceUrl: cleanBase,
        deadlines: [],
        topics: ['Synced from Moodle'],
        traps: ['Check lecture slide callouts & past quiz edge cases'],
      }));
      res.json({ courses });
    } catch (err) {
      sendRouteError(res, err);
    }
  });

  app.post('/api/college/ics', async (req, res) => {
    try {
      const { icsUrl, icsText, icsContent, courseTitle = 'College Calendar Schedule', courseCode = 'CAL-ICS' } = req.body as {
        icsUrl?: string;
        icsText?: string;
        icsContent?: string;
        courseTitle?: string;
        courseCode?: string;
      };
      let rawIcs = icsText ?? icsContent ?? '';
      if (icsUrl?.trim()) {
        const fetchUrl = icsUrl.trim().replace(/^webcal:\/\//i, 'https://');
        const urlAudit = await auditUrlWithGoldfish(fetchUrl);
        if (!urlAudit.safe) {
          return res.status(400).json({ errorCode: 'EGM_SECURITY_BLOCK', message: urlAudit.reason });
        }
        const icsRes = await fetchSafeExternal(fetchUrl, { signal: AbortSignal.timeout(10000) });
        if (!icsRes.ok) {
          return res.status(400).json({ message: `Could not fetch ICS feed (${icsRes.status}).` });
        }
        rawIcs = (await icsRes.text()).slice(0, 2 * 1024 * 1024);
      }
      if (!rawIcs.includes('VEVENT')) {
        return res.status(400).json({ message: 'No calendar VEVENT entries found in ICS feed.' });
      }
      const deadlines = parseIcsDeadlines(rawIcs).slice(0, 30);
      const course: CollegeCourse = {
        id: `ics_${Date.now()}`,
        title: courseTitle,
        code: courseCode,
        sourceType: 'ics',
        sourceUrl: icsUrl?.trim() || undefined,
        deadlines,
        topics: deadlines.slice(0, 8).map((d) => d.title),
        traps: ['Focus cram sessions on earliest exam dates first'],
      };
      res.json({ course });
    } catch (err) {
      sendRouteError(res, err);
    }
  });