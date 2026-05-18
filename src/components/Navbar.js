// components/Navbar.js
import React from 'react';
import './Navbar.css';

function Navbar({ currentPage, setCurrentPage, onLogout, userEmail }) {
  return (
    <nav className="navbar">
      <div className="nav-container">
        <h1 className="app-name">Hostel Complaint System</h1>
        
        <div className="nav-links">
          <button
            onClick={() => setCurrentPage('dashboard')}
            className={`nav-link ${currentPage === 'dashboard' ? 'active' : ''}`}
          >
            Dashboard
          </button>
          
          <button
            onClick={() => setCurrentPage('my-complaints')}
            className={`nav-link ${currentPage === 'my-complaints' ? 'active' : ''}`}
          >
            My Complaints
          </button>
        </div>

        <div className="nav-user">
          <span className="user-email">{userEmail}</span>
          <button onClick={onLogout} className="logout-btn">
            Logout
          </button>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;