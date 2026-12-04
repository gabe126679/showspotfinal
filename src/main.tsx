import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import "./styles.css";
import Home from "./pages/Home";
import ShowPage from "./pages/ShowPage";
import TicketPage from "./pages/TicketPage";
import DoorPage from "./pages/DoorPage";
import FlyerPage from "./pages/FlyerPage";
import Account from "./pages/Account";
import VenuePage from "./pages/VenuePage";
import OrderPage from "./pages/OrderPage";
import SongPage from "./pages/SongPage";
import ScorePage from "./pages/ScorePage";
import ArtistPage from "./pages/ArtistPage";
import { Privacy, Support, Terms } from "./pages/Legal";

function Shell() {
  const loc = useLocation();
  const bare = loc.pathname.startsWith("/flyer/");
  return (
    <>
      {!bare && (
        <nav className="nav">
          <Link to="/" className="brand"><img src="/icon.png" alt="" /> ShowSpot</Link>
          <span className="nav-links"><NavLink to="/artist" className="nav-link">Artists</NavLink><NavLink to="/venue" className="nav-link">Venues</NavLink><NavLink to="/account" className="nav-link">Your tickets</NavLink></span>
        </nav>
      )}
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/s/:slug" element={<ShowPage />} />
          <Route path="/t/:code" element={<TicketPage />} />
          <Route path="/door/:slug" element={<DoorPage />} />
          <Route path="/flyer/:slug" element={<FlyerPage />} />
          <Route path="/account" element={<Account />} />
          <Route path="/venue" element={<VenuePage />} />
          <Route path="/order/:sessionId" element={<OrderPage />} />
          <Route path="/song/:id" element={<SongPage />} />
          <Route path="/score/:id" element={<ScorePage />} />
          <Route path="/script/:id" element={<ScorePage />} />
          <Route path="/artist" element={<ArtistPage />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/privacy-policy" element={<Privacy />} />
          <Route path="/support" element={<Support />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<div className="page center"><h1>Page not found</h1><Link to="/">Go home</Link></div>} />
        </Routes>
      </main>
      {!bare && (
        <footer className="foot">
          <span>ShowSpot by <a href="https://albanyfirst.org">Albany First</a> · Troy, NY</span>
          <span><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/support">Support</Link></span>
        </footer>
      )}
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter><Shell /></BrowserRouter>
  </React.StrictMode>,
);
