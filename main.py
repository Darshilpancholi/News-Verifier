#!/usr/bin/env python3
"""
News Verifier Backend - FastAPI Application
Provides an API endpoint to verify news credibility using Google Gemini AI
"""

import os
import json
import logging
from typing import Dict, Any
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
import google.generativeai as genai

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Pydantic models for request/response validation
class NewsRequest(BaseModel):
    news_text: str = Field(..., min_length=1, max_length=10000, description="The news text to be verified")

class NewsResponse(BaseModel):
    classification: str = Field(..., description="Classification of the news: Valid News, Fake News, or Rumor")
    reason: str = Field(..., description="Reasoning for the classification")

# Global variable to store the configured Gemini model
gemini_model = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize and cleanup resources"""
    global gemini_model
    
    # Initialize Gemini API
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        logger.error("GEMINI_API_KEY not found in environment variables")
        raise RuntimeError("GEMINI_API_KEY not found. Please check your .env file.")
    
    try:
        genai.configure(api_key=api_key)
        gemini_model = genai.GenerativeModel('gemini-2.5-flash')
        logger.info("Gemini API initialized successfully")
    except Exception as e:
        logger.error(f"Failed to initialize Gemini API: {str(e)}")
        raise RuntimeError(f"Failed to initialize Gemini API: {str(e)}")
    
    yield
    
    # Cleanup (if needed)
    logger.info("Shutting down application")

# Create FastAPI application with lifespan events
app = FastAPI(
    title="News Verifier API",
    description="AI-powered news credibility verification system",
    version="1.0.0",
    lifespan=lifespan
)

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")

def create_verification_prompt(news_text: str) -> str:
    """Create a comprehensive prompt for news verification"""
    return f"""You are an AI trained to act as a professional fact-checker for news media. 

Your task is to analyze the following news text for credibility, sensationalism, and verifiable facts. Cross-reference the content against established, factual knowledge from your training data. Do not use external search. Only use your internal training data.

Categorize the news text into one of three specific labels:
- "Valid News": Factually accurate, verifiable information from credible sources
- "Fake News": Demonstrably false, misleading, or fabricated information
- "Rumor": Unverified claims, speculation, or subjective opinions that cannot be definitively fact-checked

If the provided text is a sensitive topic (e.g., medical advice, financial advice) or a personal opinion that cannot be fact-checked, classify it as a "Rumor" and provide a reason stating it is a subjective claim or requires expert verification.

Provide a concise, 1-2 sentence reason for the classification. The final output must be a single, strict JSON object with exactly two keys: "classification" and "reason".

News text to analyze:
"{news_text}"

Response format (JSON only):"""

@app.get("/")
async def read_root():
    """Redirect to static index page"""
    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="/static/index.html")

@app.post("/api/verify_news", response_model=NewsResponse)
async def verify_news(request: NewsRequest) -> JSONResponse:
    """
    Verify the credibility of news text using Google Gemini AI
    
    Args:
        request: NewsRequest containing the news text to verify
        
    Returns:
        JSONResponse with classification and reason
        
    Raises:
        HTTPException: For various error conditions
    """
    try:
        # Validate input
        if not request.news_text.strip():
            raise HTTPException(
                status_code=400,
                detail="News text cannot be empty"
            )
        
        # Create verification prompt
        prompt = create_verification_prompt(request.news_text.strip())
        
        # Call Gemini API
        logger.info(f"Processing verification request for text length: {len(request.news_text)}")
        
        try:
            response = gemini_model.generate_content(prompt)
            
            if not response.text:
                raise HTTPException(
                    status_code=500,
                    detail="No response received from AI model"
                )
            
            # Parse the AI response
            response_text = response.text.strip()
            logger.info(f"Received AI response: {response_text[:100]}...")
            
            # Try to parse JSON response
            try:
                # Remove any markdown formatting if present
                if "```json" in response_text:
                    response_text = response_text.split("```json")[1].split("```")[0]
                elif "```" in response_text:
                    response_text = response_text.split("```")[1].split("```")[0]
                
                result = json.loads(response_text.strip())
                
                # Validate required fields
                if "classification" not in result or "reason" not in result:
                    raise ValueError("Missing required fields in AI response")
                
                # Validate classification values
                valid_classifications = ["Valid News", "Fake News", "Rumor"]
                if result["classification"] not in valid_classifications:
                    result["classification"] = "Rumor"
                    result["reason"] = "Classification unclear - requires manual verification"
                
                return JSONResponse(content=result)
                
            except (json.JSONDecodeError, ValueError) as parse_error:
                logger.warning(f"Failed to parse AI response as JSON: {parse_error}")
                # Fallback: create a structured response
                return JSONResponse(content={
                    "classification": "Rumor",
                    "reason": "Unable to definitively classify this content - manual verification recommended"
                })
                
        except Exception as api_error:
            logger.error(f"Gemini API error: {str(api_error)}")
            raise HTTPException(
                status_code=500,
                detail=f"AI verification service temporarily unavailable: {str(api_error)}"
            )
            
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        logger.error(f"Unexpected error in verify_news: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while processing your request"
        )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler for unexpected errors"""
    logger.error(f"Global exception handler caught: {str(exc)}")
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred"}
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)