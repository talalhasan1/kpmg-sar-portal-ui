// Local defaults. Override these values for a deployed environment.
export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:8000',
  // Keep false for local developer mode. Set true in environments that require Entra sign-in.
  enableEntraAuth: true,
  // Set these values from your Entra app registration. Do not commit client secrets to this SPA.
  // msal: {
  //   clientId: 'cc03224f-e887-4a5f-9274-cbf365909c1c',
  //   authority: 'https://login.microsoftonline.com/66f356c4-eeb2-44d3-8735-c885d2d8a9b6',
  //   redirectUri: '/'
  // },
  msal: {
    clientId: 'cc03224f-e887-4a5f-9274-cbf365909c1c',
    authority: 'https://login.microsoftonline.com/66f356c4-eeb2-44d3-8735-c885d2d8a9b6',
    redirectUri: 'http://localhost:4200/'
  },
  // Delegated scope exposed by the backend API app registration.
  apiScopes: ['api://cc03224f-e887-4a5f-9274-cbf365909c1c/access_as_user']
};
