import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

const Publications = [
  {
    kind: 'Book',
    title: 'Data Wrangling on AWS',
    venue: 'Packt Publishing',
    description:
      "A practical guide to cleaning, organizing, and preparing complex data for analysis on AWS.",
    href: 'https://www.amazon.com/dp/1801810907',
  },
  {
    kind: 'AWS Big Data Blog',
    title:
      'Build incremental data pipelines to load transactional data changes using AWS DMS, Delta 2.0, and Amazon EMR Serverless',
    venue: 'with Monjumi Sarma',
    description:
      'Capturing changes from Aurora PostgreSQL with AWS DMS and transforming them into a Delta Lake table on S3 with EMR Serverless, queryable through Athena.',
    href: 'https://aws.amazon.com/blogs/big-data/build-incremental-data-pipelines-to-load-transactional-data-changes-using-aws-dms-delta-2-0-and-amazon-emr-serverless/',
  },
  {
    kind: 'AWS Database Blog',
    title:
      'Build an incremental data load solution using AWS DMS checkpoints and database logs',
    venue: 'with Prabodh Pawar',
    description:
      'Using AWS DMS with database transaction logs and checkpoint storage to run periodic incremental loads without keeping a DMS instance running continuously.',
    href: 'https://aws.amazon.com/blogs/database/build-an-incremental-data-load-solution-using-aws-dms-checkpoints-and-database-logs/',
  },
];

function PublicationCard({kind, title, venue, description, href}) {
  return (
    <div className="col col--4 margin-bottom--lg">
      <Link to={href} className={styles.card}>
        <span className={styles.kind}>{kind}</span>
        <Heading as="h3" className={styles.cardTitle}>
          {title}
        </Heading>
        <p className={styles.venue}>{venue}</p>
        <p className={styles.description}>{description}</p>
        <span className={styles.readMore}>Read more →</span>
      </Link>
    </div>
  );
}

export default function FeaturedWriting() {
  return (
    <section className={styles.section}>
      <div className="container">
        <Heading as="h2" className="text--center margin-bottom--sm">
          Featured writing
        </Heading>
        <p className={styles.sectionSubtitle}>
          Where I've put data engineering thinking into print.
        </p>
        <div className="row">
          {Publications.map((p) => (
            <PublicationCard key={p.title} {...p} />
          ))}
        </div>
      </div>
    </section>
  );
}
