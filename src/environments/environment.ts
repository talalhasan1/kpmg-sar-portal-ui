// Local defaults. Override these values for a deployed environment.
export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:8000',
  // Keep false for local developer mode. Set true in environments that require Entra sign-in.
  enableEntraAuth: false,
  // Automatically sign out after this period without user activity.
  idleSessionTimeoutMs: 2 * 60 * 60 * 1000,
  // msal: {
  //   clientId: 'd342cf9b-0765-49c2-9fb6-656e6ea09699',
  //   authority: 'https://login.microsoftonline.com/a9dd7f54-ea8c-4fbb-a848-35b12343b9a7',
  //   redirectUri: 'http://localhost:4200/'
  // },
  // // Delegated scope exposed by the backend API app registration.
  // apiScopes: ['api://d342cf9b-0765-49c2-9fb6-656e6ea09699/access_as_user'],
  // Octans Digital Microsoft Entra ID app registration for local development. Uncomment the following lines to use this app registration instead of the production app registration.
  msal: {
    clientId: 'cc03224f-e887-4a5f-9274-cbf365909c1c',
    authority: 'https://login.microsoftonline.com/66f356c4-eeb2-44d3-8735-c885d2d8a9b6',
    redirectUri: 'http://localhost:4200/'
  },
  // Delegated scope exposed by the backend API app registration.
  apiScopes: ['api://cc03224f-e887-4a5f-9274-cbf365909c1c/access_as_user']
};
