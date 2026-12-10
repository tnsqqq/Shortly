process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://urlshortner:urlshortner@localhost:5432/urlshortner';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-0123456789abcdefghijklmn';
process.env.PORT = process.env.PORT || '0';
