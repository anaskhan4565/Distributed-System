const apiKey = process.env.EVENT_API_KEY;

if (!apiKey) {
  console.error('===========================');
  console.error('ERROR: EVENT_API_KEY environment variable is not set');
  console.error('===========================');
  process.exit(1);
}

function authenticateApiKey(req, res, next) {
  const key = req.headers['x-api-key'];
  
  if (!key) {
    return res.status(403).json({ 
      error: 'Forbidden', 
      message: 'API key is required in x-api-key header' 
    });
  }
  
  if (key !== apiKey) {
    return res.status(403).json({ 
      error: 'Forbidden', 
      message: 'Invalid API key' 
    });
  }
  
  next();
}

module.exports = { authenticateApiKey }; 