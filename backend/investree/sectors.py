"""NSE sector metadata for the supported ticker universe."""

from __future__ import annotations

SECTOR_MAP = {
    "IT": ["TCS.NS", "INFY.NS", "HCLTECH.NS", "WIPRO.NS", "TECHM.NS"],
    "Banking & Finance": ["HDFCBANK.NS", "ICICIBANK.NS", "KOTAKBANK.NS", "SBIN.NS", "AXISBANK.NS", "INDUSINDBK.NS", "BAJFINANCE.NS", "BAJAJFINSV.NS", "HDFCLIFE.NS", "SBILIFE.NS"],
    "Energy & Power": ["RELIANCE.NS", "ONGC.NS", "NTPC.NS", "POWERGRID.NS", "COALINDIA.NS"],
    "Pharma & Healthcare": ["SUNPHARMA.NS", "DRREDDY.NS", "CIPLA.NS", "DIVISLAB.NS", "APOLLOHOSP.NS"],
    "Auto": ["MARUTI.NS", "M&M.NS", "BAJAJ-AUTO.NS", "EICHERMOT.NS", "HEROMOTOCO.NS"],
    "FMCG & Consumer": ["ITC.NS", "HINDUNILVR.NS", "NESTLEIND.NS", "BRITANNIA.NS", "TATACONSUM.NS", "ASIANPAINT.NS", "TITAN.NS"],
    "Metals & Mining": ["TATASTEEL.NS", "JSWSTEEL.NS", "HINDALCO.NS", "GRASIM.NS", "ADANIENT.NS"],
    "Infrastructure & Industrials": ["LT.NS", "ULTRACEMCO.NS", "SHREECEM.NS", "HAL.NS", "ABB.NS", "DLF.NS"],
    "Telecom & Chemicals": ["BHARTIARTL.NS", "UPL.NS"],
}

STOCK_NAMES = {
    "RELIANCE.NS": "Reliance Industries", "TCS.NS": "Tata Consultancy Services",
    "INFY.NS": "Infosys", "HDFCBANK.NS": "HDFC Bank", "ICICIBANK.NS": "ICICI Bank",
    "KOTAKBANK.NS": "Kotak Mahindra Bank", "HCLTECH.NS": "HCL Technologies",
    "LT.NS": "Larsen & Toubro", "ITC.NS": "ITC", "SBIN.NS": "State Bank of India",
    "BHARTIARTL.NS": "Bharti Airtel", "ASIANPAINT.NS": "Asian Paints",
    "BAJFINANCE.NS": "Bajaj Finance", "BAJAJFINSV.NS": "Bajaj Finserv",
    "HINDUNILVR.NS": "Hindustan Unilever", "MARUTI.NS": "Maruti Suzuki",
    "NESTLEIND.NS": "Nestle India", "NTPC.NS": "NTPC", "ONGC.NS": "ONGC",
    "POWERGRID.NS": "Power Grid Corporation", "TITAN.NS": "Titan",
    "ULTRACEMCO.NS": "UltraTech Cement", "WIPRO.NS": "Wipro", "TECHM.NS": "Tech Mahindra",
    "SUNPHARMA.NS": "Sun Pharma", "ADANIENT.NS": "Adani Enterprises",
    "DIVISLAB.NS": "Divi's Laboratories", "EICHERMOT.NS": "Eicher Motors",
    "APOLLOHOSP.NS": "Apollo Hospitals", "GRASIM.NS": "Grasim Industries",
    "JSWSTEEL.NS": "JSW Steel", "TATASTEEL.NS": "Tata Steel", "DRREDDY.NS": "Dr. Reddy's Laboratories",
    "HEROMOTOCO.NS": "Hero MotoCorp", "CIPLA.NS": "Cipla", "COALINDIA.NS": "Coal India",
    "HDFCLIFE.NS": "HDFC Life", "HINDALCO.NS": "Hindalco Industries",
    "INDUSINDBK.NS": "IndusInd Bank", "BAJAJ-AUTO.NS": "Bajaj Auto",
    "BRITANNIA.NS": "Britannia Industries", "SBILIFE.NS": "SBI Life",
    "UPL.NS": "UPL", "AXISBANK.NS": "Axis Bank", "SHREECEM.NS": "Shree Cement",
    "TATACONSUM.NS": "Tata Consumer Products", "M&M.NS": "Mahindra & Mahindra",
    "HAL.NS": "Hindustan Aeronautics", "DLF.NS": "DLF", "ABB.NS": "ABB India",
}

TICKER_TO_INDUSTRY = {
    ticker: industry
    for industry, tickers in SECTOR_MAP.items()
    for ticker in tickers
}


def get_stock_meta(ticker: str) -> dict:
    ticker = (ticker or "").strip().upper()
    symbol = ticker[:-3] if ticker.endswith(".NS") else ticker
    return {
        "ticker": ticker,
        "symbol": symbol,
        "name": STOCK_NAMES.get(ticker, symbol),
        "industry": TICKER_TO_INDUSTRY.get(ticker, "Other"),
    }
