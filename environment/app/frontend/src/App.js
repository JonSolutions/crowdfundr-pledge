import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function CampaignCard({ campaign, onUpdateGoal, onPledge, onCancelPledge }) {
  const [isEditing, setIsEditing] = useState(false);

  async function handlePledgeSubmit(e) {
    e.preventDefault();
    const amount = Number(e.target.elements.amount.value);
    await onPledge(campaign.id, amount);
    e.target.reset();
  }

  const pct = Math.min(100, Math.floor((campaign.totalRaised / campaign.goal) * 100));

  return (
    <div className="card" data-testid={`camp-${campaign.id}`}>
      <h2 className="title" data-testid={`title-${campaign.id}`}>
        {campaign.title}
      </h2>

      <div className="edit-goal-btn">
        {isEditing ? (
          <input
            type="number"
            defaultValue={campaign.goal}
            onBlur={(e) => {
              onUpdateGoal(campaign.id, e.target.value);
              setIsEditing(false);
            }}
            autoFocus
            data-testid={`goal-input-${campaign.id}`}
          />
        ) : (
          <button onClick={() => setIsEditing(true)} data-testid={`edit-btn-${campaign.id}`}>
            Edit Goal
          </button>
        )}
      </div>

      <div style={{ margin: '10px 0' }}>
        <strong data-testid={`status-${campaign.id}`}>Status: {campaign.status}</strong>
      </div>

      <div data-testid={`stats-${campaign.id}`}>
        <span data-testid={`raised-${campaign.id}`}>Raised: ${campaign.totalRaised.toFixed(2)}</span> /
        <span data-testid={`goal-${campaign.id}`}> Goal: ${campaign.goal.toFixed(2)}</span>
        <span data-testid={`backers-${campaign.id}`} style={{ marginLeft: '15px' }}>
          ({campaign.backersCount} Backers)
        </span>
      </div>

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${pct}%` }}></div>
      </div>

      <form onSubmit={handlePledgeSubmit} style={{ marginTop: '15px' }}>
        <input name="amount" type="number" step="0.01" placeholder="Pledge Amount" required />
        <button type="submit" data-testid={`pledge-btn-${campaign.id}`} style={{ marginLeft: '10px' }}>
          Pledge Now
        </button>
      </form>

      <div style={{ marginTop: '15px' }}>
        {campaign.pledges
          .filter((p) => !p.canceled)
          .map((p) => (
            <div key={p.id} className="pledge-row" data-testid={`pledge-${p.id}`}>
              <span>Pledge: ${p.amount.toFixed(2)}</span>
              <button
                className="danger"
                onClick={() => onCancelPledge(campaign.id, p.id)}
                data-testid={`cancel-${p.id}`}
              >
                Cancel
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}

export default function App() {
  const [campaigns, setCampaigns] = useState([]);
  const [newTitle, setNewTitle] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [error, setError] = useState('');

  const fetchCampaigns = useCallback(async () => {
    setCampaigns(await api.getCampaigns());
  }, []);

  useEffect(() => {
    fetchCampaigns().catch((e) => setError(e.message));
  }, [fetchCampaigns]);

  async function handleCreateCampaign(e) {
    e.preventDefault();
    setError('');
    try {
      await api.createCampaign(newTitle, newGoal);
      setNewTitle('');
      setNewGoal('');
      await fetchCampaigns();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUpdateGoal(id, goal) {
    setError('');
    try {
      await api.updateGoal(id, goal);
      await fetchCampaigns();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePledge(id, amount) {
    setError('');
    try {
      await api.makePledge(id, amount);
      await fetchCampaigns();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelPledge(campId, pledgeId) {
    setError('');
    try {
      await api.cancelPledge(campId, pledgeId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h1>CrowdFundr</h1>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <form onSubmit={handleCreateCampaign} style={{ marginBottom: '30px' }}>
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Campaign Title"
          required
        />
        <input
          value={newGoal}
          onChange={(e) => setNewGoal(e.target.value)}
          type="number"
          placeholder="Target Goal"
          required
          style={{ margin: '0 10px' }}
        />
        <button type="submit" data-testid="create-btn">
          Create Campaign
        </button>
      </form>

      {campaigns.map((camp) => (
        <CampaignCard
          key={camp.id}
          campaign={camp}
          onUpdateGoal={handleUpdateGoal}
          onPledge={handlePledge}
          onCancelPledge={handleCancelPledge}
        />
      ))}
    </div>
  );
}
