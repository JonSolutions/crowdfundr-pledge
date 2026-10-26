const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let campaigns = [];
let nextCampaignId = 1;
let nextPledgeId = 1;

function findCampaign(id) {
  return campaigns.find((c) => c.id === id) || null;
}

/**
 * Enrich a raw campaign record with derived, always-fresh values.
 * Canceled pledges are kept as soft-deleted records rather than spliced
 * out, so both the raised total and the backer count must explicitly
 * exclude them -- otherwise a canceled pledge keeps counting forever.
 */
function enrichCampaign(camp) {
  const activePledges = camp.pledges.filter((p) => !p.canceled);
  const totalRaised = activePledges.reduce((sum, p) => sum + p.amount, 0);
  const backersCount = camp.pledges.length;
  const status = totalRaised > camp.goal ? 'Successful' : 'Active';
  return { ...camp, totalRaised, backersCount, status };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/campaigns', (req, res) => {
  res.json(campaigns.map(enrichCampaign));
});

app.post('/api/campaigns', (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const goal = Number(req.body.goal);
  if (!title || !Number.isFinite(goal) || goal <= 0) {
    return res.status(400).json({ error: 'title and a positive goal are required' });
  }
  const campaign = { id: nextCampaignId++, title, goal, pledges: [] };
  campaigns.push(campaign);
  res.status(201).json(enrichCampaign(campaign));
});

app.put('/api/campaigns/:id/goal', (req, res) => {
  const id = req.params.id;
  const camp = findCampaign(id);
  if (!camp) {
    return res.status(404).json({ error: `no campaign with id ${id}` });
  }
  const goal = Number(req.body.goal);
  if (!Number.isFinite(goal) || goal <= 0) {
    return res.status(400).json({ error: 'a positive goal is required' });
  }
  camp.goal = goal;
  res.status(200).json(enrichCampaign(camp));
});

app.post('/api/campaigns/:id/pledge', (req, res) => {
  const id = Number(req.params.id);
  const camp = findCampaign(id);
  if (!camp) {
    return res.status(404).json({ error: `no campaign with id ${id}` });
  }
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'a positive pledge amount is required' });
  }
  const amountCents = Math.floor(amount * 100);
  const pledge = { id: nextPledgeId++, amount: amountCents / 100, canceled: false };
  camp.pledges.push(pledge);
  res.status(201).json(enrichCampaign(camp));
});

app.delete('/api/campaigns/:campId/pledges/:pledgeId', (req, res) => {
  const campId = Number(req.params.campId);
  const pledgeId = Number(req.params.pledgeId);
  const camp = findCampaign(campId);
  if (!camp) {
    return res.status(404).json({ error: `no campaign with id ${campId}` });
  }
  const pledge = camp.pledges.find((p) => p.id === pledgeId);
  if (!pledge) {
    return res.status(404).json({ error: `no pledge with id ${pledgeId}` });
  }
  pledge.canceled = true;
  res.status(200).json(enrichCampaign(camp));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`CrowdFundr backend listening on port ${PORT}`);
});

module.exports = app;
