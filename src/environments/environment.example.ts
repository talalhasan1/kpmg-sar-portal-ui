export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:8000',
  enableEntraAuth: false,
  msal: { clientId: '', authority: '', redirectUri: '/' },
  // Example: ['api://<API-APPLICATION-ID>/access_as_user']
  apiScopes: [] as string[]
};
