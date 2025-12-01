const axios = require('axios');
const AdmZip = require('adm-zip');

exports.handler = async (event) => {
  const path = event.path;
  let body;
  try {
    body = JSON.parse(event.body);
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }
  const { token, owner, repo } = body;

  if (!token || !owner || !repo) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Missing parameters' }) };
  }

  // Trigger workflow
  if (path === '/api/trigger') {
    try {
      await axios.post(
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/main.yml/dispatches`,
        { ref: 'main' },
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.v3+json' } }
      );
      return { statusCode: 200, body: JSON.stringify({ message: 'Workflow triggered' }) };
    } catch (err) {
      return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
    }
  }

  // Get RDP details (polling logic)
  if (path === '/api/details') {
    try {
      const runsRes = await axios.get(
        `https://api.github.com/repos/${owner}/${repo}/actions/runs?status=in_progress&per_page=5`,
        { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.v3+json' } }
      );
      const runs = runsRes.data.workflow_runs;

      for (const run of runs) {
        const logsRes = await axios.get(
          `https://api.github.com/repos/${owner}/${repo}/actions/runs/${run.id}/logs`,
          { headers: { Authorization: `Bearer ${token}` }, responseType: 'arraybuffer' }
        );
        const zip = new AdmZip(logsRes.data);
        const zipEntries = zip.getEntries();

        let maintainLog = null;
        for (const entry of zipEntries) {
          if (entry.entryName.includes('Maintain Connection')) {
            maintainLog = zip.readAsText(entry);
            break;
          }
        }

        if (maintainLog) {
          const ipMatch = maintainLog.match(/Address: (\S+)/);
          const passMatch = maintainLog.match(/Password: (\S+)/);
          const ip = ipMatch ? ipMatch[1] : null;
          const password = passMatch ? passMatch[1] : null;
          const username = 'RDP';

          if (ip && password) {
            return { statusCode: 200, body: JSON.stringify({ ip, username, password }) };
          }
        }
      }
      return { statusCode: 200, body: JSON.stringify({ message: 'No details yet' }) };
    } catch (err) {
      return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
    }
  }

  return { statusCode: 404, body: JSON.stringify({ error: 'Not found' }) };
};