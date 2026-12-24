"""Rysunki 29 skilli, narysowane od zera dla RS Helper. Pole ma 48 × 48 jednostek, margines co najmniej 3.

Nie przerysowujemy ikon z gry: motyw ma być zrozumiały dla gracza, ale kompozycja jest nasza.
Klasy: s = cienki ciemny kontur wewnątrz rysunku. Gradienty: patrz GRADIENTS, użycie url(#nazwa).
"""

# nazwa: (jasny, środek, ciemny), światło pada z lewej góry
GRADIENTS = {
    "steel": ("#ffffff", "#b4bec8", "#5b6672"), "dark": ("#8b919b", "#4c525c", "#23262c"),
    "gold": ("#fff3b0", "#f0b93a", "#96600f"), "wood": ("#d79a58", "#94592a", "#4d2a10"),
    "red": ("#ff8f7c", "#d92a22", "#74090d"), "blue": ("#92b8ff", "#355fd6", "#15246f"),
    "green": ("#c6f56a", "#4fae2a", "#14591a"), "leather": ("#d49a66", "#99603a", "#50290f"),
    "bone": ("#fffdf0", "#dfd3b0", "#93825c"), "stone": ("#d3cdc0", "#928b7e", "#4d483f"),
    "fire": ("#ffd23c", "#ff7a14", "#c22308"), "teal": ("#d5fff2", "#43d9bd", "#0b6d74"),
    "purple": ("#e9b5ff", "#9a3fe0", "#401078"), "clay": ("#ffb27c", "#cf6a35", "#7a2f14"),
    "skin": ("#ffd9b0", "#e0a06a", "#92552c"), "ghost": ("#e2f4ff", "#7fb0dc", "#2f5488"),
    "orange": ("#ffc074", "#f58220", "#a8440a"),
}

ART = {
    # But ze skrzydłem
    "Agility": """
      <path class="s" fill="url(#steel)" d="M20 17C15 7 8 4 3 5c0 4 2 6 4 7-1 0-2 0-3 0 1 4 3 6 6 7-1 1-2 1-3 1 3 5 8 6 13 5z"/>
      <path d="M7 8c5 1 9 5 12 11M8 14c4 1 8 3 11 7" fill="none" stroke="#6e7a88" stroke-width="1.6"/>
      <path class="s" fill="url(#gold)" d="M17 9h15v18c2 4 12 4 13 12v2H16c-2-6 2-13 1-20z"/>
      <path class="s" fill="url(#leather)" d="M16 8h17v6H16z"/>
      <path class="s" fill="url(#wood)" d="M15 39h30v5H29l-2-2h-3l-1 2h-8z"/>
      <path d="M26 22h7M26 27h8" stroke="#7a4a10" stroke-width="2.2"/>""",
    # Pęknięta amfora
    "Archaeology": """
      <path d="M16 12C4 9 4 25 13 25M32 12c12-3 12 13 3 13" fill="none" stroke="#5e240f" stroke-width="6.5"/>
      <path d="M16 12C4 9 4 25 13 25M32 12c12-3 12 13 3 13" fill="none" stroke="#d9773f" stroke-width="3.5"/>
      <path class="s" fill="url(#clay)" d="M18 9h12c0 7 8 9 8 18 0 8-6 11-8 14H18c-2-3-8-6-8-14 0-9 8-11 8-18z"/>
      <path class="s" fill="url(#clay)" d="M14 4h20v6H14zM16 40h16v5H16z"/>
      <path fill="#3a1a10" d="M11 22h26l1 3H10zM11 31h26l-2 3H13z"/>
      <path d="M14 28l4-3 4 3 4-3 4 3 4-3" fill="none" stroke="#ffe0a8" stroke-width="2"/>
      <path d="M31 11l-4 5 4 3-3 4" fill="none" stroke="#3a1a10" stroke-width="1.8"/>""",
    # Miecz ostrzem w dół
    "Attack": """
      <path class="s" fill="url(#steel)" d="M12 17l5-5 26 24 2 9-9-2z"/>
      <path d="M15 15l28 28" stroke="#5c6875" stroke-width="2"/>
      <path class="s" fill="url(#gold)" d="M4 20c0-3 2-3 4-3l9-9c0-2 0-4 3-4s4 4 2 6L10 22c-2 2-6 1-6-2z"/>
      <path class="s" fill="url(#red)" d="M5 9l4-4 6 6-4 4z"/>
      <circle class="s" cx="6" cy="6" r="3.3" fill="url(#gold)"/>""",
    # Serce szlifowane jak klejnot
    "Constitution": """
      <path class="s" fill="url(#red)" d="M24 44L4 23V12l7-7h8l5 5 5-5h8l7 7v11z"/>
      <path fill="#ff9d8c" d="M11 5h8l5 5-9 5L4 12z"/><path fill="#ffcabd" d="M11 5h8l-4 10L4 12z" opacity=".7"/>
      <path fill="#f04a3c" d="M29 5h8l7 7-11 3-9-5z"/><path fill="#e8332a" d="M15 15l9-5 9 5-9 29z"/>
      <path fill="#a81218" d="M44 12v11L24 44l9-29z"/><path fill="#cf2220" d="M4 12v11l20 21-9-29z"/>
      <path d="M8 13l4-4h5" fill="none" stroke="#fff" stroke-width="2.2"/>""",
    # Domek gracza
    "Construction": """
      <path class="s" fill="url(#stone)" d="M32 6h6v13h-6z"/>
      <path class="s" fill="url(#bone)" d="M8 22h32v22H8z"/>
      <path d="M9 23v20M39 23v20M8 32h32M30 22v10" stroke="#7a4a22" stroke-width="3"/>
      <path class="s" fill="url(#red)" d="M24 4l21 19-3 4-18-15L6 27l-3-4z"/>
      <path class="s" fill="url(#red)" d="M24 8l17 16H7z"/>
      <path class="s" fill="url(#wood)" d="M13 44V32c0-5 9-5 9 0v12z"/><circle cx="19.5" cy="38" r="1.3" fill="#ffd75e"/>
      <path class="s" fill="#ffd75e" d="M28 31h8v7h-8z"/><path d="M32 31v7" stroke="#5a3515" stroke-width="1.5"/>""",
    # Patelnia z jajkiem
    "Cooking": """
      <path class="s" fill="url(#wood)" d="M31 26l5-5 9 16c1 4-3 8-7 6z" transform="rotate(-8 38 34)"/>
      <circle class="s" cx="20" cy="20" r="16.5" fill="url(#dark)"/>
      <circle cx="20" cy="20" r="12.8" fill="#1c1e23"/>
      <path fill="#fffdf4" d="M13 12c4-4 8-1 11-1 6 0 8 5 6 9-1 3 1 6-3 9s-7-1-11 0-8-2-7-7c0-4 1-7 4-10z"/>
      <circle class="s" cx="19.5" cy="20" r="5.8" fill="url(#orange)"/><circle cx="17.8" cy="18" r="1.7" fill="#fff4c4"/>""",
    # Szpulka nici z igłą
    "Crafting": """
      <path class="s" fill="url(#wood)" d="M7 5h24v7H7zM7 37h24v7H7z"/>
      <path class="s" fill="url(#purple)" d="M9 12h20v25H9z"/>
      <path d="M9 18l20-3M9 23l20-3M9 28l20-3M9 33l20-3" stroke="#4d1488" stroke-width="1.7"/>
      <path d="M29 33c6 2 8-3 6-7s1-9 5-10" fill="none" stroke="#c77cff" stroke-width="2.4"/>
      <path class="s" fill="url(#steel)" d="M38 8c0-5 6-5 6 0l-1 22-3 15-3-15z"/>
      <path d="M41 9v6" stroke="#2c333c" stroke-width="1.8"/>""",
    # Tarcza dzielona w krzyż
    "Defence": """
      <path class="s" fill="url(#steel)" d="M5 5h38v18c0 12-9 18-19 22C14 41 5 35 5 23z"/>
      <path fill="#2f5bd0" d="M9 9h13v14H9zM26 25h13c-1 8-6 12-13 16z"/>
      <path fill="#e6b53a" d="M26 9h13v14H26zM9 25h13v16c-7-4-12-8-13-16z"/>
      <path fill="#fff" opacity=".3" d="M9 9h13L9 21zM26 9h13L26 21z"/>
      <circle class="s" cx="24" cy="24" r="5.5" fill="url(#steel)"/>""",
    # Błędny ognik
    "Divination": """
      <path fill="url(#teal)" class="s" d="M25 3c2 8 14 13 14 25 0 10-7 17-15 17S9 38 9 29c0-7 4-10 6-15 2 2 3 4 3 7 5-4 8-10 7-18z"/>
      <path fill="#effff9" d="M25 20c1 5 7 7 7 13 0 5-4 8-8 8s-8-3-8-8c0-4 3-5 4-8 1 1 2 2 2 3 2-2 3-5 3-8z"/>
      <circle cx="21.5" cy="33" r="1.9" fill="#0b6d74"/><circle cx="27.5" cy="33" r="1.9" fill="#0b6d74"/>
      <circle cx="39" cy="10" r="3" fill="#8ff5dc"/><circle cx="8" cy="10" r="2.5" fill="#8ff5dc"/><circle cx="43" cy="19" r="1.9" fill="#43d9bd"/>""",
    # Brama do lochu
    "Dungeoneering": """
      <path class="s" fill="url(#stone)" d="M4 44V23C4 10 13 4 24 4s20 6 20 19v21z"/>
      <path d="M4 24h7M4 34h7M37 24h7M37 34h7M10 12l5 5M38 12l-5 5M24 4v7" stroke="#48433a" stroke-width="1.8"/>
      <path class="s" fill="#120c0a" d="M11 44V24c0-9 6-13 13-13s13 4 13 13v20z"/>
      <path fill="#e8641a" opacity=".75" d="M13 44c2-9 6-13 11-13s9 4 11 13z"/>
      <path d="M17 14v28M24 12v31M31 14v28M12 23h24M12 33h24" stroke="#c2c7cd" stroke-width="2.6"/>
      <path fill="#c2c7cd" d="M15 40h4l-2 5zM22 40h4l-2 5zM29 40h4l-2 5z"/>""",
    # Marchewka
    "Farming": """
      <path class="s" fill="url(#green)" d="M29 19C22 12 24 5 28 3c2 3 3 5 3 8 2-4 5-7 10-8 0 5-2 8-5 10 3-1 6 0 9 2-2 5-9 8-16 4z"/>
      <path class="s" fill="url(#orange)" d="M22 14c6-3 15 5 12 12C30 34 16 42 4 45 6 32 13 18 22 14z"/>
      <path d="M17 19l6 4M25 33l-6-4M12 28l5 3M30 20l-4-2" stroke="#9c3f08" stroke-width="2"/>""",
    # Ognisko
    "Firemaking": """
      <path class="s" fill="url(#fire)" d="M26 3c1 8 13 13 12 25-1 8-7 11-14 11S11 35 10 28c-1-7 4-10 5-16 3 2 4 5 4 8 5-4 8-10 7-17z"/>
      <path fill="#ffe45e" d="M25 17c1 6 7 8 6 14-1 5-4 7-7 7s-7-2-7-7c0-4 3-5 4-8 1 1 2 2 2 4 2-3 3-6 2-10z"/>
      <path fill="#fffbe0" d="M24 28c1 3 3 4 3 6 0 3-1 4-3 4s-3-1-3-4c0-2 2-3 3-6z"/>
      <path class="s" fill="url(#wood)" d="M4 35l3-4 36 9-2 5zM44 35l-3-4-36 9 2 5z"/>
      <circle cx="6.5" cy="41.5" r="1.7" fill="#e8bd84"/><circle cx="41.5" cy="41.5" r="1.7" fill="#e8bd84"/>""",
    # Ryba na haczyku
    "Fishing": """
      <path d="M40 5v11c0 7-8 7-8 1" fill="none" stroke="#1d242c" stroke-width="5"/>
      <path d="M40 5v11c0 7-8 7-8 1" fill="none" stroke="#e8eef4" stroke-width="2.6"/>
      <path class="s" fill="url(#ghost)" d="M13 30L3 21c5-1 9 1 12 4 7-8 18-9 25-4 3 2 4 5 4 7-2 8-9 13-17 13-5 0-9-2-12-5-3 4-7 6-12 5z"/>
      <path class="s" fill="#3f73ad" d="M22 21c2-6 8-7 13-4l-2 3z"/>
      <path d="M33 21c-3 5-3 11 1 17M25 27c-1 2-1 4 0 6M20 27c-1 2-1 4 0 6" fill="none" stroke="#2f5488" stroke-width="1.9"/>
      <circle cx="38.5" cy="27" r="2.2" fill="#10151c"/>""",
    # Strzała z dużymi lotkami
    "Fletching": """
      <path d="M10 38L36 12" stroke="#3d210c" stroke-width="6"/><path d="M10 38L36 12" stroke="#c98d4e" stroke-width="3.2"/>
      <path class="s" fill="url(#steel)" d="M45 3l-5 18-5-3-6-6-3-4z"/><path d="M44 4L33 15" stroke="#5b6672" stroke-width="1.6"/>
      <path class="s" fill="url(#green)" d="M10 36L4 30 15 17l7 1v6zM12 38l6 6 13-11-1-7h-6z"/>
      <path d="M8 31l9-9M17 40l9-9" stroke="#14591a" stroke-width="1.7"/>""",
    # Fiolka z liściem
    "Herblore": """
      <path class="s" fill="url(#wood)" d="M18 3h12v7H18z"/>
      <path class="s" fill="#d9eef2" d="M17 9h14v4h-2v8c8 3 12 8 12 13 0 7-6 11-17 11S7 41 7 34c0-5 4-10 12-13v-8h-2z"/>
      <path fill="url(#green)" d="M11 30h26c4 8-3 12-13 12S7 38 11 30z"/>
      <path class="s" fill="#e9ff9c" d="M16 39c-1-8 6-13 16-12 0 9-6 14-13 11z"/><path d="M17 39l10-8" stroke="#2f7d1f" stroke-width="1.9"/>
      <path d="M21 13v9c-4 2-7 4-8 7" fill="none" stroke="#fff" stroke-width="2.2"/>""",
    # Trop z pazurami
    "Hunter": """
      <g class="s" fill="url(#leather)"><path d="M24 23c7 0 14 8 14 14 0 7-7 7-14 6-7 1-14 1-14-6 0-6 7-14 14-14z"/>
      <ellipse cx="7.5" cy="23" rx="4" ry="5.5" transform="rotate(-20 7.5 23)"/><ellipse cx="17.5" cy="14.5" rx="4.5" ry="6.2"/>
      <ellipse cx="30.5" cy="14.5" rx="4.5" ry="6.2"/><ellipse cx="40.5" cy="23" rx="4" ry="5.5" transform="rotate(20 40.5 23)"/></g>
      <path class="s" fill="url(#bone)" d="M3 17l1-7 5 6zM14 8l3-6 4 6zM27 8l4-6 3 6zM39 16l5-6 1 7z"/>""",
    # Zębatka z błyskawicą
    "Invention": """
      <path class="s" fill="url(#gold)" d="M20 3h8l1 6 4 2 5-4 5 6-3 5 1 4 5 2v7l-6 1-2 4 3 6-6 5-5-4-3 1-1 3h-8l-1-4-4-1-5 3-5-5 3-5-1-4-5-2v-7l5-2 2-4-3-5 5-6 5 4 4-2z"/>
      <circle class="s" cx="24" cy="24.5" r="11.5" fill="#1b2c4a"/>
      <path class="s" fill="#7fe3ff" d="M27 13l-10 13h6l-3 11 12-14h-7z"/>""",
    # Tiara
    "Magic": """
      <path class="s" fill="url(#blue)" d="M8 38c5-8 7-20 14-28 3-4 8-6 15-4-3 1-5 3-5 6 1 9 4 18 8 26z"/>
      <path class="s" fill="url(#blue)" d="M3 39c4-5 38-5 42 0-3 7-39 7-42 0z"/>
      <path class="s" fill="url(#gold)" d="M10 32c8 3 20 3 28 0l2 6c-9 3-23 3-32 0z"/>
      <path fill="#ffe14a" d="M24 14l1.5 4 4 .3-3 2.7 1 4-3.5-2.200L20.5 25l1-4-3-2.7 4-.3z"/>""",
    # Kilof i ruda
    "Mining": """
      <path class="s" fill="url(#wood)" d="M13 15l4-4 27 28-5 5z"/>
      <path class="s" fill="url(#steel)" d="M3 29C2 14 14 2 30 4l1 4c-5 1-9 3-12 6l-5 5c-3 3-5 6-6 11z"/>
      <path class="s" fill="url(#gold)" d="M12 12l6-3 5 6-7 7-6-5z"/>
      <path class="s" fill="url(#stone)" d="M4 44l3-9 8-3 7 5 2 7z"/><path fill="#58c7f2" d="M7 39l5-4 3 4-4 4zM17 37l4 2-1 5h-4z"/>""",
    # Czaszka w fioletowym płomieniu
    "Necromancy": """
      <path class="s" fill="url(#purple)" d="M25 2c2 5 6 5 8 10l4-4c1 5 8 10 7 20-1 9-9 16-20 16S4 37 4 27c0-8 5-11 6-18l5 5c4-3 8-6 10-12z"/>
      <path class="s" fill="url(#bone)" d="M24 14c9 0 14 6 14 13 0 5-2 7-5 9v7H15v-7c-3-2-5-4-5-9 0-7 5-13 14-13z"/>
      <path fill="#2a0a48" d="M14 27c0-4 8-4 8 1 0 4-7 5-8 0zM26 28c0-5 8-5 8-1-1 5-8 4-8 0zM24 32l2.5 4h-5z"/>
      <circle cx="18.5" cy="28" r="1.7" fill="#dd8bff"/><circle cx="29.5" cy="28" r="1.7" fill="#dd8bff"/>
      <path d="M20 38v5M24 38v5M28 38v5" stroke="#5b4b33" stroke-width="1.7"/>""",
    # Promienista gwiazda w pierścieniu
    "Prayer": """
      <circle cx="24" cy="24" r="14.5" fill="none" stroke="#6b430a" stroke-width="6.5"/><circle cx="24" cy="24" r="14.5" fill="none" stroke="url(#gold)" stroke-width="3.8"/>
      <path class="s" fill="url(#gold)" d="M24 17l13-6-6 13 6 13-13-6-13 6 6-13-6-13z"/>
      <path class="s" fill="#fffef2" d="M24 2l5 17 17 5-17 5-5 17-5-17-17-5 17-5z"/><circle cx="24" cy="24" r="3.5" fill="#ffe58a"/>""",
    # Napięty łuk
    "Ranged": """
      <path d="M17 4L7 24l10 20" fill="none" stroke="#efe6cf" stroke-width="1.9"/>
      <path class="s" fill="url(#wood)" d="M14 3c18 1 25 10 25 21S32 44 14 45l1-5c12-2 17-8 17-16S27 10 15 8z"/>
      <path class="s" fill="url(#gold)" d="M32 18h7v12h-7z"/>
      <path d="M6 24h32" stroke="#3d210c" stroke-width="5"/><path d="M6 24h32" stroke="#e0b070" stroke-width="2.6"/>
      <path class="s" fill="url(#steel)" d="M37 18l9 6-9 6z"/><path class="s" fill="url(#red)" d="M3 18h6l5 6-5 6H3l3-6z"/>""",
    # Kamień ze świecącym znakiem
    "Runecrafting": """
      <path class="s" fill="url(#stone)" d="M15 4l17-1 10 9 3 16-8 13-16 4L7 38 3 22z"/>
      <path fill="#fff" opacity=".22" d="M15 4l17-1 3 7-16 2L8 23l-5-1z"/>
      <path d="M24 11v26M24 13l9 8-9 7-9-7z" fill="none" stroke="#0a3a66" stroke-width="7" stroke-linejoin="round"/>
      <path d="M24 11v26M24 13l9 8-9 7-9-7zM17 36h14" fill="none" stroke="#62d4ff" stroke-width="3.2" stroke-linejoin="round"/>""",
    # Rogaty demon
    "Slayer": """
      <path class="s" fill="url(#bone)" d="M13 19C4 17 2 9 5 3c2 5 6 7 13 8zM35 19c9-2 11-10 8-16-2 5-6 7-13 8z"/>
      <path class="s" fill="url(#red)" d="M24 9c10 0 15 6 14 15l-4 12-10 9-10-9-4-12C9 15 14 9 24 9z"/>
      <path fill="#4a0508" d="M12 21l10 5-1 5c-5 0-8-3-9-10zM36 21l-10 5 1 5c5 0 8-3 9-10z"/>
      <path fill="#ffe14a" d="M13.5 24l7.5 3.5-1 2.500c-4 0-5.5-2-6.5-6zM34.5 24l-7.5 3.5 1 2.500c4 0 5.5-2 6.5-6z"/>
      <path fill="#2a0305" d="M16 35h16l-8 6z"/><path fill="#fffdf0" d="M18 35h4l-2 4zM26 35h4l-2 4z"/>""",
    # Kowadło z rozgrzaną sztabą
    "Smithing": """
      <path class="s" fill="url(#fire)" d="M13 12l5-9h23l-4 13H12z"/><path fill="#fff3a0" d="M19 5h19l-1 4H17z"/>
      <path class="s" fill="url(#dark)" d="M12 15h32v8c-7 0-11 3-11 8l6 7v6H11v-6l7-7c0-4-2-6-6-6C7 25 4 22 3 17z"/>
      <path d="M6 18h36" stroke="#d3d9e2" stroke-width="2"/>
      <path fill="#ffd23c" d="M6 5l4 3-4 3zM42 9l4-4v6z"/>""",
    # Pięść w karwaszu
    "Strength": """
      <path class="s" fill="url(#leather)" d="M12 32h24l2 13H10z"/><path d="M11 39h26" stroke="#ffd75e" stroke-width="2.8"/>
      <path class="s" fill="url(#skin)" d="M8 14h32v14c0 5-4 7-8 7H16c-5 0-8-3-8-8z"/>
      <g class="s" fill="url(#skin)"><rect x="6" y="6" width="9.5" height="18" rx="4.5"/><rect x="15" y="4" width="9.5" height="20" rx="4.5"/><rect x="24" y="4" width="9.5" height="20" rx="4.5"/><rect x="33" y="6" width="9" height="18" rx="4.3"/>
      <path d="M7 22c8-3 18-2 24 1 3 2 2 7-2 7-6 0-9-1-13 1-6 1-10-3-9-9z"/></g>""",
    # Widmowy wilk na wprost
    "Summoning": """
      <path class="s" fill="url(#ghost)" d="M7 3l12 9h10L41 3l1 19 3 8-9 4-7 10H19l-7-10-9-4 3-8z"/>
      <path fill="#1f3c68" d="M10 9l6 6-6 6zM38 9l-6 6 6 6z"/>
      <path fill="#f2fbff" d="M24 18l5 10 8 3-9 11h-8l-9-11 8-3z"/>
      <path fill="#0d1b33" d="M11 23l9 3-2 4c-4 0-6-2-7-7zM37 23l-9 3 2 4c4 0 6-2 7-7zM20 35h8l-4 5z"/>
      <circle cx="16.5" cy="27" r="1.6" fill="#7ffcff"/><circle cx="31.5" cy="27" r="1.6" fill="#7ffcff"/>""",
    # Zakapturzony złodziej w masce
    "Thieving": """
      <path class="s" fill="url(#leather)" d="M24 3c12 2 18 13 18 25l3 16H3l3-16C6 16 12 5 24 3z"/>
      <path class="s" fill="#140e0c" d="M24 11c9 2 12 9 12 18 0 7-5 13-12 13s-12-6-12-13c0-9 3-16 12-18z"/>
      <path fill="#e0a06a" d="M13 23c6-3 16-3 22 0l1 7H12z"/>
      <path fill="#1d1a24" d="M12 22c7 1 17 1 24 0v9c-5 2-9 1-12-2-3 3-7 4-12 2z"/>
      <path fill="#fff" d="M14 24l8 1.500c0 5-8 5-8-1.500zM34 24l-8 1.500c0 5 8 5 8-1.500z"/>""",
    # Topór w pniu
    "Woodcutting": """
      <path class="s" fill="url(#wood)" d="M5 31h33v9l4 5H2l3-5z"/>
      <ellipse class="s" cx="21.5" cy="31" rx="16.5" ry="5.5" fill="#e8bd84"/><ellipse cx="21.5" cy="31" rx="9" ry="2.6" fill="none" stroke="#a06a35" stroke-width="1.7"/>
      <path class="s" fill="url(#leather)" d="M20 14l3-5 22 8-2 6z"/>
      <path class="s" fill="url(#steel)" d="M12 7l14 2 1 9-2 13C16 32 8 27 5 19c4-2 7-6 7-12z" transform="rotate(-14 18 19)"/>""",
}
