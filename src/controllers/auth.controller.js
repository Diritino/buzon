export function createAuthController({ googleOAuthService }) {
  return {
    startGoogleAuth(_req, res, next) {
      try {
        const { url } = googleOAuthService.createAuthorizationUrl();
        return res.redirect(url);
      } catch (error) {
        return next(error);
      }
    },

    async handleGoogleCallback(req, res, next) {
      try {
        const result = await googleOAuthService.handleCallback({
          code: typeof req.query.code === "string" ? req.query.code : undefined,
          state: typeof req.query.state === "string" ? req.query.state : undefined,
          error: typeof req.query.error === "string" ? req.query.error : undefined
        });

        return res.status(200).json({
          success: true,
          message: "Autorización OAuth 2.0 con Google Drive completada correctamente.",
          data: result
        });
      } catch (error) {
        return next(error);
      }
    },

    async getGoogleStatus(req, res, next) {
      try {
        const verifyDrive = req.query.verify === "true";
        const status = await googleOAuthService.getAuthStatus({ verifyDrive });
        return res.status(200).json({
          success: true,
          data: status
        });
      } catch (error) {
        return next(error);
      }
    }
  };
}
