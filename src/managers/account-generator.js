const crypto = require('crypto');

class AccountDataGenerator {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.usedEmails = new Set();
    this.usedPasswords = new Set();
  }

  generateAccountData() {
    const firstName = this.generateFirstName();
    const lastName = this.generateLastName();
    const email = this.generateEmail(firstName, lastName);
    const password = this.generatePassword();
    const birthDate = this.generateBirthDate();
    const recoveryEmail = this.generateRecoveryEmail(firstName, lastName);

    const accountData = {
      firstName,
      lastName,
      email,
      password,
      birthDate,
      recoveryEmail,
      phoneNumber: null, // We don't use phone numbers
      gender: this.generateGender(),
      createdAt: new Date(),
      persona: this.generatePersona(firstName, lastName)
    };

    this.logger.debug(`Generated account data for: ${email}`);
    return accountData;
  }

  generateFirstName() {
    const firstNames = [
      // Common American names
      'John', 'James', 'Robert', 'Michael', 'William', 'David', 'Richard', 'Joseph', 'Thomas', 'Charles',
      'Christopher', 'Daniel', 'Matthew', 'Anthony', 'Mark', 'Donald', 'Steven', 'Andrew', 'Kenneth', 'Joshua',
      'Kevin', 'Brian', 'George', 'Timothy', 'Ronald', 'Jason', 'Edward', 'Jeffrey', 'Ryan', 'Jacob',
      'Gary', 'Nicholas', 'Eric', 'Jonathan', 'Stephen', 'Larry', 'Justin', 'Scott', 'Brandon', 'Benjamin',
      
      // Women's names
      'Mary', 'Patricia', 'Jennifer', 'Linda', 'Elizabeth', 'Barbara', 'Susan', 'Jessica', 'Sarah', 'Karen',
      'Nancy', 'Lisa', 'Betty', 'Helen', 'Sandra', 'Donna', 'Carol', 'Ruth', 'Sharon', 'Michelle',
      'Laura', 'Sarah', 'Kimberly', 'Deborah', 'Dorothy', 'Lisa', 'Nancy', 'Karen', 'Betty', 'Helen',
      'Sandra', 'Donna', 'Carol', 'Ruth', 'Sharon', 'Michelle', 'Laura', 'Emily', 'Ashley', 'Emma'
    ];

    return firstNames[Math.floor(Math.random() * firstNames.length)];
  }

  generateLastName() {
    const lastNames = [
      'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez',
      'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin',
      'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson',
      'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores',
      'Green', 'Adams', 'Nelson', 'Baker', 'Hall', 'Rivera', 'Campbell', 'Mitchell', 'Carter', 'Roberts',
      'Turner', 'Phillips', 'Parker', 'Evans', 'Edwards', 'Collins', 'Stewart', 'Sanchez', 'Morris', 'Rogers'
    ];

    return lastNames[Math.floor(Math.random() * lastNames.length)];
  }

  generateEmail(firstName, lastName) {
    const currentYear = new Date().getFullYear();
    const emailFormats = [
      `${firstName.toLowerCase()}${lastName.toLowerCase()}${this.getRandomNumber(1, 999)}`,
      `${firstName.toLowerCase()}${lastName.toLowerCase()}${currentYear}`,
      `${firstName.toLowerCase()}.${lastName.toLowerCase()}${this.getRandomNumber(1, 99)}`,
      `${firstName.toLowerCase()}_${lastName.toLowerCase()}${this.getRandomNumber(1, 999)}`,
      `${firstName.toLowerCase()}${lastName.toLowerCase().slice(0, 3)}${this.getRandomNumber(10, 99)}`,
      `${firstName.toLowerCase().slice(0, 3)}${lastName.toLowerCase()}${this.getRandomNumber(1, 999)}`,
      `${firstName.toLowerCase()}${this.getRandomNumber(1, 99)}${lastName.toLowerCase()}`,
      `${lastName.toLowerCase()}${firstName.toLowerCase()}${this.getRandomNumber(1, 999)}`
    ];

    let email;
    let attempts = 0;
    const maxAttempts = 50;

    do {
      const format = emailFormats[Math.floor(Math.random() * emailFormats.length)];
      email = `${format}@gmail.com`;
      attempts++;
    } while (this.usedEmails.has(email) && attempts < maxAttempts);

    if (attempts >= maxAttempts) {
      // Fallback to guaranteed unique email
      email = `${firstName.toLowerCase()}${lastName.toLowerCase()}${Date.now()}${this.getRandomNumber(1, 999)}@gmail.com`;
    }

    this.usedEmails.add(email);
    return email;
  }

  generatePassword() {
    const minLength = 12;
    const maxLength = 16;
    const length = Math.floor(Math.random() * (maxLength - minLength + 1)) + minLength;

    const lowercase = 'abcdefghijklmnopqrstuvwxyz';
    const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const numbers = '0123456789';
    const symbols = '!@#$%^&*()_+-=[]{}|;:,.<>?';

    let password = '';
    
    // Ensure at least one character from each category
    password += lowercase[Math.floor(Math.random() * lowercase.length)];
    password += uppercase[Math.floor(Math.random() * uppercase.length)];
    password += numbers[Math.floor(Math.random() * numbers.length)];
    password += symbols[Math.floor(Math.random() * symbols.length)];

    // Fill the rest randomly
    const allChars = lowercase + uppercase + numbers + symbols;
    for (let i = 4; i < length; i++) {
      password += allChars[Math.floor(Math.random() * allChars.length)];
    }

    // Shuffle the password
    password = password.split('').sort(() => Math.random() - 0.5).join('');

    // Ensure uniqueness
    let attempts = 0;
    while (this.usedPasswords.has(password) && attempts < 10) {
      password = this.generatePassword();
      attempts++;
    }

    this.usedPasswords.add(password);
    return password;
  }

  generateBirthDate() {
    // Generate age between 18 and 65
    const currentYear = new Date().getFullYear();
    const age = Math.floor(Math.random() * (65 - 18 + 1)) + 18;
    const birthYear = currentYear - age;
    
    const month = Math.floor(Math.random() * 12) + 1;
    const daysInMonth = new Date(birthYear, month, 0).getDate();
    const day = Math.floor(Math.random() * daysInMonth) + 1;

    return {
      year: birthYear,
      month: month,
      day: day,
      formatted: `${month.toString().padStart(2, '0')}/${day.toString().padStart(2, '0')}/${birthYear}`
    };
  }

  generateRecoveryEmail(firstName, lastName) {
    const domains = ['outlook.com', 'hotmail.com', 'yahoo.com', 'protonmail.com'];
    const domain = domains[Math.floor(Math.random() * domains.length)];
    
    const formats = [
      `${firstName.toLowerCase()}.${lastName.toLowerCase()}`,
      `${firstName.toLowerCase()}${lastName.toLowerCase()}`,
      `${firstName.toLowerCase()}_${lastName.toLowerCase()}`,
      `${lastName.toLowerCase()}${firstName.toLowerCase().slice(0, 1)}`,
      `${firstName.toLowerCase().slice(0, 1)}${lastName.toLowerCase()}`
    ];

    const format = formats[Math.floor(Math.random() * formats.length)];
    return `${format}${this.getRandomNumber(1, 999)}@${domain}`;
  }

  generateGender() {
    const genders = ['male', 'female', 'other', 'prefer-not-to-say'];
    return genders[Math.floor(Math.random() * genders.length)];
  }

  generatePersona(firstName, lastName) {
    const interests = [
      'technology', 'gaming', 'music', 'movies', 'sports', 'travel', 'cooking',
      'photography', 'reading', 'fitness', 'art', 'science', 'history',
      'business', 'education', 'health', 'fashion', 'cars', 'nature', 'pets'
    ];

    const occupations = [
      'Software Developer', 'Teacher', 'Manager', 'Student', 'Consultant',
      'Designer', 'Engineer', 'Analyst', 'Researcher', 'Sales Representative',
      'Marketing Specialist', 'Accountant', 'Nurse', 'Doctor', 'Lawyer',
      'Architect', 'Writer', 'Artist', 'Photographer', 'Entrepreneur'
    ];

    const locations = [
      'New York, NY', 'Los Angeles, CA', 'Chicago, IL', 'Houston, TX',
      'Phoenix, AZ', 'Philadelphia, PA', 'San Antonio, TX', 'San Diego, CA',
      'Dallas, TX', 'San Jose, CA', 'Austin, TX', 'Jacksonville, FL',
      'Seattle, WA', 'Denver, CO', 'Boston, MA', 'Nashville, TN',
      'Atlanta, GA', 'Miami, FL', 'Portland, OR', 'Las Vegas, NV'
    ];

    return {
      fullName: `${firstName} ${lastName}`,
      interests: this.getRandomItems(interests, 3, 6),
      occupation: occupations[Math.floor(Math.random() * occupations.length)],
      location: locations[Math.floor(Math.random() * locations.length)],
      profileType: this.generateProfileType()
    };
  }

  generateProfileType() {
    const types = [
      'professional',
      'student',
      'casual',
      'business',
      'creative',
      'technical'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }

  getRandomItems(array, min, max) {
    const count = Math.floor(Math.random() * (max - min + 1)) + min;
    const shuffled = [...array].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }

  getRandomNumber(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // Generate realistic search queries based on persona
  generateSearchQueries(persona) {
    const baseQueries = [
      'weather today',
      'news headlines',
      'local restaurants',
      'movie showtimes'
    ];

    const interestQueries = {
      technology: ['latest tech news', 'new gadgets 2024', 'programming tutorials'],
      gaming: ['new video games', 'gaming reviews', 'esports news'],
      music: ['new music releases', 'concert tickets', 'music streaming'],
      travel: ['travel destinations', 'flight deals', 'hotel booking'],
      cooking: ['easy recipes', 'cooking tips', 'restaurant reviews'],
      fitness: ['workout routines', 'healthy recipes', 'gym near me'],
      business: ['market news', 'business trends', 'investment tips']
    };

    let queries = [...baseQueries];
    
    persona.interests.forEach(interest => {
      if (interestQueries[interest]) {
        queries.push(...interestQueries[interest]);
      }
    });

    return queries;
  }

  // Generate consistent typing patterns
  generateTypingPattern(text) {
    const baseDelay = 80; // Base delay between keystrokes
    const variation = 40; // Random variation
    
    return text.split('').map((char, index) => {
      let delay = baseDelay + (Math.random() * variation);
      
      // Slower for uppercase letters
      if (char === char.toUpperCase() && char !== char.toLowerCase()) {
        delay += 20;
      }
      
      // Faster for common words
      const commonWords = ['the', 'and', 'that', 'have', 'for', 'not', 'with', 'you'];
      const currentWord = text.slice(0, index + 1).split(' ').pop();
      if (commonWords.includes(currentWord.toLowerCase())) {
        delay -= 10;
      }
      
      return Math.max(delay, 30); // Minimum delay
    });
  }

  // Validate generated data
  validateAccountData(accountData) {
    const errors = [];

    if (!accountData.email || !accountData.email.includes('@gmail.com')) {
      errors.push('Invalid email format');
    }

    if (!accountData.password || accountData.password.length < 8) {
      errors.push('Password too weak');
    }

    if (!accountData.firstName || !accountData.lastName) {
      errors.push('Missing name data');
    }

    if (!accountData.birthDate || accountData.birthDate.year < 1940) {
      errors.push('Invalid birth date');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  // Generate batch of account data
  generateBatch(count) {
    const batch = [];
    
    for (let i = 0; i < count; i++) {
      const accountData = this.generateAccountData();
      const validation = this.validateAccountData(accountData);
      
      if (validation.isValid) {
        batch.push(accountData);
      } else {
        this.logger.warn(`Invalid account data generated: ${validation.errors.join(', ')}`);
        i--; // Retry this iteration
      }
    }

    this.logger.info(`Generated batch of ${batch.length} account records`);
    return batch;
  }

  // Clear used data (for memory management)
  clearUsedData() {
    this.usedEmails.clear();
    this.usedPasswords.clear();
    this.logger.debug('Cleared used email and password cache');
  }

  getStats() {
    return {
      usedEmailsCount: this.usedEmails.size,
      usedPasswordsCount: this.usedPasswords.size
    };
  }
}

module.exports = AccountDataGenerator;