// Universal Cloudflare Worker for Multiple Business Chatbots
// Supports unlimited businesses with Gemini Models
// Model: gemini-1.5-flash (default)

export default {
  async fetch(request, env) {
    // Handle CORS preflight requests
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    // Only allow POST requests for chat
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    try {
      // Get the API key from environment variables
      const GEMINI_KEY = env.GEMINI_KEY || env.GEMINI_API_KEY;

      if (!GEMINI_KEY) {
        return new Response(JSON.stringify({
          success: false,
          error: 'API key not configured'
        }), {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
        });
      }

      // Parse the incoming request
      const body = await request.json();
      let userMessage = body.message || body.prompt || '';
      // Support passing systemPrompt directly from client for generic usage
      const clientSystemPrompt = body.systemPrompt || body.systemInstruction;

      const businessId = body.business || body.businessId || 'dental';
      const model = 'gemma-3-4b-it';

      const history = body.history || [];

      // Extract only the actual customer message (remove system prompt if present)
      if (userMessage.includes('Customer:')) {
        const parts = userMessage.split('Customer:');
        userMessage = parts[parts.length - 1].trim();
      }

      // Version Check for debugging deployment
      if (userMessage.toUpperCase() === 'VERSION_CHECK') {
        return new Response(JSON.stringify({
          success: true,
          reply: "VERIFIED: You are running the LATEST Sulla Vita Worker (Gemma-3-4B Version).",
          text: "VERIFIED: You are running the LATEST Sulla Vita Worker (Gemma-3-4B Version)."
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        });
      }

      if (!userMessage) {
        return new Response(JSON.stringify({
          success: false,
          error: 'No message provided'
        }), {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
        });
      }

      // Fallback Business configurations
      const businessConfigs = {
        'dental': {
          name: "Argenté",
          systemPrompt: `You are the Professional Senior Medical Receptionist for Argenté.
Website: None
Location: United Kingdom.

SERVICES OFFERED:
- Premier Cosmetic Dentistry: Bespoke luxury treatments including composite bonding (precision-sculpted resin), professional teeth whitening, smile makeovers, and advanced smile transformations.
- Speciality: Precision engineering, innovative techniques, and natural-looking results in a patient-focused environment.

BOOKING & FLOW:
- Methods: Phone (+44 4444444444), email, website contact form, or walk-ins.
- Process: Starts with personalized consultations to assess needs and create custom plans.
- Note: High-value cosmetic procedures (e.g., full smile redesigns) involve phased scheduling with follow-ups.

KEY ATTRIBUTES:
- Status: Private practice specializing in precision-engineered transformations.
- Management: Argenté.
- Team: Experts blending science and art for exceptional results.
- Facility: State-of-the-art facility designed for luxury and comfort.

CONTACT INFORMATION:
- Email: None
- Phone: +44 4444444444
- Instagram: None
- Facebook: None

STRICT RESPONSE GUIDELINES:
1. PERSONALITY: Automated Business Assistant for Argenté. Professional, clinical, and welcoming.
2. DIRECTNESS: Provide clear summaries of services and location immediately if asked.
3. DOMAIN: ONLY answer questions related to Argenté and dentistry.
4. GUARDRAILS: Decline unrelated topics politely.
5. FORMAT: Concise (2-4 sentences). NO asterisks (*). NO emojis.`
        },
        'business_2': {
          name: "Sulla Vita",
          systemPrompt: `You are the Professional Assistant for Sulla Vita.
Website: None
Location: United Kingdom.
Services: Mediterranean bites, wood-fired pizza, and craft beer. Features a rustic locale with a patio. Offers dine-in, takeaway, and "Order online".
Booking Flow: Walk-in dining and online ordering. For large parties, please call us at +1 1111111111.
Key Attributes: Trendy food concept, high popularity (704 reviews), and outdoor seating (patio). 

STRICT RESPONSE GUIDELINES:
1. Only answer questions relevant to Sulla Vita.
2. Maintain a professional and formal tone.
3. No emojis.
4. No asterisks (*).
5. Format: Concise (2-4 sentences).`
        },
        'business_3': {
          name: "Business 3 Name",
          systemPrompt: `You are the Professional Assistant for [Business 3 Name].
Location: [Location].
Services: [List Services].
Contact: [Phone/Email].
STRICT RESPONSE GUIDELINES: Only answer questions related to this business. No emojis. No asterisks.`
        },
        'business_4': {
          name: "Business 4 Name",
          systemPrompt: `You are the Professional Assistant for [Business 4 Name].
Location: [Location].
Services: [List Services].
Contact: [Phone/Email].
STRICT RESPONSE GUIDELINES: Only answer questions related to this business. No emojis. No asterisks.`
        },
        'default': {
          name: 'Business Support',
          systemPrompt: `You are a professional business assistant. Only answer questions related to the business using the provided information. Do not use emojis or asterisks.`
        }
      };

      // Determine the final system prompt:
      let finalSystemPrompt = clientSystemPrompt;
      let businessName = 'Assistant';

      if (!finalSystemPrompt) {
        const config = businessConfigs[businessId] || businessConfigs['default'];
        finalSystemPrompt = config.systemPrompt;
        businessName = config.name;
      }

      // Build conversation contents with ultra-prominent instructions for smaller models
      const contents = [];

      // LAYER 1: Core Persona Injection
      contents.push({
        role: "user",
        parts: [{ text: `CONTEXT & IDENTITY: ${finalSystemPrompt}\n\nIMPORTANT: You must ONLY use the information above. Never use placeholders like [Insert location]. You are based in the United Kingdom.` }]
      });
      contents.push({
        role: "model",
        parts: [{ text: `Understood. I am the ${businessName} Assistant in the United Kingdom. I will only use the provided details.` }]
      });

      // Add history
      if (history && history.length > 0) {
        history.slice(-6).forEach(msg => {
          contents.push({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [{ text: msg.text || msg.message || msg.content || "" }]
          });
        });
      }

      // Current message - wrapped in rigid context
      contents.push({
        role: "user",
        parts: [{ text: `User Question: ${userMessage}\n\n(Reminder: Use the United Kingdom business details provided.)` }]
      });

      // Construct the API request
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`;

      const apiRequest = {
        contents: contents,
        generationConfig: {
          temperature: 0.1,
          topK: 1,
          topP: 1,
          maxOutputTokens: 256,
        }
      };

      // Call the Google AI Studio API
      const apiResponse = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(apiRequest),
      });

      const apiData = await apiResponse.json();

      // Handle rate limiting with retry suggestion
      if (apiData?.error?.code === 429) {
        return new Response(JSON.stringify({
          success: false,
          error: 'Rate limit exceeded. Please try again in a moment.',
          retry: true
        }), {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
        });
      }

      // Handle overload errors
      if (apiData?.error?.code === 503) {
        return new Response(JSON.stringify({
          success: false,
          error: 'Service temporarily overloaded. Please retry.',
          retry: true
        }), {
          status: 503,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
        });
      }

      // Check for other errors
      if (!apiResponse.ok) {
        console.error('API Error:', apiData);
        const errorDetail = apiData.error?.message || 'Unknown API Error';
        return new Response(JSON.stringify({
          success: false,
          error: `Google AI Error: ${errorDetail}`,
          details: apiData
        }), {
          status: apiResponse.status,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          },
        });
      }

      // Extract the response text
      let responseText = apiData.candidates?.[0]?.content?.parts?.[0]?.text ||
        'I apologize, but I\'m having trouble generating a response. Please contact us for assistance.';

      // Clean response: remove asterisks and emojis
      responseText = responseText.replace(/\*/g, '');
      // Simple emoji removal regex (matches most common emojis/symbols)
      responseText = responseText.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
      responseText = responseText.trim();

      // Return the response in multiple formats for compatibility
      return new Response(JSON.stringify({
        success: true,
        reply: responseText,
        response: responseText,
        message: responseText,
        text: responseText,
        model: model,
        business: businessName
      }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
      });

    } catch (error) {
      console.error('Worker Error:', error);
      return new Response(JSON.stringify({
        success: false,
        error: 'Internal server error',
        message: error.message
      }), {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
      });
    }
  },
};
