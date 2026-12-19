# Deployment rollback

This runbook describes a fictional checkout service.

## Rollback trigger

Roll back when the checkout error rate stays above 5% for three consecutive minutes after a rollout.

## Recovery checks

Confirm that the stable version is serving traffic and that the checkout error rate has returned to baseline before closing the rollout incident.
