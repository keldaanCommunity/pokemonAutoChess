A new webhook needs to be set up for publishing in Discord #server-status channel

The env variable to store that webhook is named DISCORD_SERVER_STATUS_WEBHOOK_URL. It needs to be added to all machines.

I also propose to rename DISCORD_WEBHOOK_URL to DISCORD_BOT_CREATION_WEBHOOK_URL, since this is a specific web hook for that purpose. This is not done yet, just a proposal.