/**
 * News Verifier Frontend JavaScript
 * Handles user interactions and API communication for news verification
 */

// DOM element references
const newsInput = document.getElementById('news-input');
const verifyBtn = document.getElementById('verify-btn');
const resultsSection = document.getElementById('results-section');
const loadingIndicator = document.getElementById('loading-indicator');
const resultsContainer = document.getElementById('results-container');
const errorContainer = document.getElementById('error-container');
const classificationText = document.getElementById('classification-text');
const reasonText = document.getElementById('reason-text');
const errorMessage = document.getElementById('error-message');
const clearResultsBtn = document.getElementById('clear-results');
const retryBtn = document.getElementById('retry-btn');
const characterCount = document.querySelector('.character-count');

// Application state
let isVerifying = false;
let currentRequest = null;

/**
 * Initialize the application
 */
function init() {
    setupEventListeners();
    updateCharacterCount();
    validateInput();
    
    // Focus on input field when page loads
    newsInput.focus();
    
    console.log('News Verifier initialized successfully');
}

/**
 * Set up all event listeners
 */
function setupEventListeners() {
    // Verify button click
    verifyBtn.addEventListener('click', handleVerifyClick);
    
    // Clear results button click
    clearResultsBtn.addEventListener('click', clearResults);
    
    // Retry button click
    retryBtn.addEventListener('click', handleRetryClick);
    
    // Input events
    newsInput.addEventListener('input', handleInputChange);
    newsInput.addEventListener('paste', handlePaste);
    
    // Keyboard shortcuts
    newsInput.addEventListener('keydown', handleKeyDown);
    
    // Prevent form submission if wrapped in form
    const form = newsInput.closest('form');
    if (form) {
        form.addEventListener('submit', (e) => e.preventDefault());
    }
}

/**
 * Handle input changes - update character count and validate
 */
function handleInputChange() {
    updateCharacterCount();
    validateInput();
}

/**
 * Handle paste events with slight delay to ensure content is processed
 */
function handlePaste() {
    setTimeout(() => {
        updateCharacterCount();
        validateInput();
    }, 10);
}

/**
 * Handle keyboard shortcuts
 */
function handleKeyDown(event) {
    // Ctrl/Cmd + Enter to verify
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        if (!isVerifying && newsInput.value.trim()) {
            handleVerifyClick();
        }
    }
    
    // Escape to clear results
    if (event.key === 'Escape') {
        clearResults();
        newsInput.focus();
    }
}

/**
 * Update character count display
 */
function updateCharacterCount() {
    const currentLength = newsInput.value.length;
    const maxLength = 10000;
    characterCount.textContent = `${currentLength.toLocaleString()} / ${maxLength.toLocaleString()} characters`;
    
    // Change color based on character count
    if (currentLength > maxLength * 0.9) {
        characterCount.style.color = 'var(--fake-color)';
    } else if (currentLength > maxLength * 0.8) {
        characterCount.style.color = 'var(--rumor-color)';
    } else {
        characterCount.style.color = 'var(--text-muted)';
    }
}

/**
 * Validate input and update button state
 */
function validateInput() {
    const text = newsInput.value.trim();
    const isValid = text.length > 0 && text.length <= 10000;
    
    verifyBtn.disabled = !isValid || isVerifying;
    
    // Update button text based on state
    const btnText = verifyBtn.querySelector('.btn-text');
    if (isVerifying) {
        btnText.textContent = 'Verifying...';
    } else if (!text) {
        btnText.textContent = 'Enter Text First';
    } else if (text.length > 10000) {
        btnText.textContent = 'Text Too Long';
    } else {
        btnText.textContent = 'Verify News';
    }
}

/**
 * Handle verify button click
 */
async function handleVerifyClick() {
    const text = newsInput.value.trim();
    
    if (!text) {
        showError('Please enter some news text to verify.');
        newsInput.focus();
        return;
    }
    
    if (text.length > 10000) {
        showError('News text is too long. Please limit to 10,000 characters.');
        newsInput.focus();
        return;
    }
    
    await verifyNews(text);
}

/**
 * Handle retry button click
 */
function handleRetryClick() {
    clearResults();
    newsInput.focus();
}

/**
 * Main function to verify news with the backend API
 */
async function verifyNews(text) {
    try {
        // Set loading state
        setLoadingState(true);
        hideAllContainers();
        showContainer(loadingIndicator);
        
        // Scroll to results section smoothly
        resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        
        // Prepare API request
        const requestBody = {
            news_text: text
        };
        
        // Cancel any previous request
        if (currentRequest) {
            currentRequest.abort();
        }
        
        // Create new AbortController for this request
        const controller = new AbortController();
        currentRequest = controller;
        
        console.log('Sending verification request...', { textLength: text.length });
        
        // Make API call
        const response = await fetch('/api/verify_news', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal
        });
        
        // Clear current request reference
        currentRequest = null;
        
        // Check if request was successful
        if (!response.ok) {
            const errorData = await response.json().catch(() => null);
            throw new Error(
                errorData?.detail || 
                `Server error (${response.status}): ${response.statusText}`
            );
        }
        
        // Parse response
        const result = await response.json();
        console.log('Verification result received:', result);
        
        // Validate response structure
        if (!result.classification || !result.reason) {
            throw new Error('Invalid response format from server');
        }
        
        // Display results
        displayResults(result);
        
    } catch (error) {
        console.error('Verification error:', error);
        
        // Handle specific error types
        if (error.name === 'AbortError') {
            console.log('Request was cancelled');
            return; // Don't show error for cancelled requests
        }
        
        let errorMsg = 'An unexpected error occurred while verifying the news.';
        
        if (error.message.includes('fetch')) {
            errorMsg = 'Unable to connect to the verification service. Please check your internet connection and try again.';
        } else if (error.message.includes('Server error (5')) {
            errorMsg = 'The verification service is temporarily unavailable. Please try again in a few moments.';
        } else if (error.message) {
            errorMsg = error.message;
        }
        
        showError(errorMsg);
        
    } finally {
        // Reset loading state
        setLoadingState(false);
    }
}

/**
 * Display verification results
 */
function displayResults(result) {
    try {
        // Hide other containers
        hideAllContainers();
        
        // Set classification text and styling
        const classification = result.classification;
        const reason = result.reason;
        
        classificationText.textContent = classification;
        reasonText.textContent = reason;
        
        // Remove existing classification classes
        classificationText.classList.remove('valid-news', 'fake-news', 'rumor');
        
        // Add appropriate class based on classification
        switch (classification.toLowerCase()) {
            case 'valid news':
                classificationText.classList.add('valid-news');
                break;
            case 'fake news':
                classificationText.classList.add('fake-news');
                break;
            case 'rumor':
                classificationText.classList.add('rumor');
                break;
            default:
                classificationText.classList.add('rumor');
                console.warn('Unknown classification:', classification);
        }
        
        // Show results container
        showContainer(resultsContainer);
        
        // Log result for debugging
        console.log('Results displayed successfully:', { classification, reason });
        
    } catch (error) {
        console.error('Error displaying results:', error);
        showError('Error displaying verification results. Please try again.');
    }
}

/**
 * Show error message
 */
function showError(message) {
    hideAllContainers();
    errorMessage.textContent = message;
    showContainer(errorContainer);
    
    // Log error for debugging
    console.error('Error shown to user:', message);
}

/**
 * Clear all results and reset UI
 */
function clearResults() {
    hideAllContainers();
    
    // Cancel any ongoing request
    if (currentRequest) {
        currentRequest.abort();
        currentRequest = null;
    }
    
    // Reset verification state
    setLoadingState(false);
    
    // Clear result content
    classificationText.textContent = '';
    reasonText.textContent = '';
    errorMessage.textContent = '';
    
    // Remove classification classes
    classificationText.classList.remove('valid-news', 'fake-news', 'rumor');
    
    console.log('Results cleared');
}

/**
 * Set loading state
 */
function setLoadingState(loading) {
    isVerifying = loading;
    validateInput(); // This will update button state
    
    if (loading) {
        verifyBtn.setAttribute('aria-busy', 'true');
        newsInput.setAttribute('aria-busy', 'true');
    } else {
        verifyBtn.removeAttribute('aria-busy');
        newsInput.removeAttribute('aria-busy');
    }
}

/**
 * Hide all result containers
 */
function hideAllContainers() {
    loadingIndicator.classList.add('hidden');
    resultsContainer.classList.add('hidden');
    errorContainer.classList.add('hidden');
}

/**
 * Show a specific container
 */
function showContainer(container) {
    container.classList.remove('hidden');
}

/**
 * Utility function to debounce function calls
 */
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Add some easter eggs and keyboard shortcuts info
 */
function showKeyboardShortcuts() {
    console.log(`
🔍 News Verifier Keyboard Shortcuts:
• Ctrl/Cmd + Enter: Verify news
• Escape: Clear results and focus input
• Tips: You can paste URLs, headlines, or full articles!
    `);
}

/**
 * Handle window events
 */
window.addEventListener('load', () => {
    // Show keyboard shortcuts in console
    showKeyboardShortcuts();
    
    // Add some helpful tips to the console
    console.log('%c🔍 News Verifier loaded successfully!', 'color: #2563eb; font-weight: bold;');
    console.log('Try pasting a news headline or article to verify its credibility.');
});

// Handle page visibility changes to cancel requests if user leaves
document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentRequest) {
        currentRequest.abort();
        currentRequest = null;
        setLoadingState(false);
    }
});

// Initialize the application when DOM is loaded
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

// Export functions for potential testing (if needed)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        verifyNews,
        displayResults,
        clearResults,
        validateInput
    };
}